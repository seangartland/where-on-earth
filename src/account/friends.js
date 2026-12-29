import { ACCOUNTS_ENABLED, FRIEND_QUEUE_KEY, PACK_QUEUE_KEY } from '../core/config.js';
import { localDateKey } from '../core/format.js';
import { state } from '../core/state.js';
import { accountApi } from './api.js';
import { isSignedIn, readAccountSession } from './session.js';
import { syncDrawInk } from '../game/draw-ink.js';

const dailyPins = new Map();
const progressionAwards = new Map();
// The player's own profile, as last fetched. Session state only: a cold
// start still fetches, and the customizer's saved loadout is applied here so
// identity surfaces can paint it before any network answer arrives.
let ownProfile = null;
// The ordered top-friends pin list, from the same /v1/friends payload the
// friends page already reads. One cache for both pin surfaces (the Sketch
// sheet and Passport Friends); keyed by account so a sign-in change never
// shows the previous player's pins.
let topFriends = null;
let topFriendsKey = null;
let topFriendsLoad = null;

function sessionToken() {
  if (!ACCOUNTS_ENABLED || !isSignedIn()) return null;
  return readAccountSession()?.sessionToken || null;
}

async function request(path, options = {}) {
  const token = sessionToken();
  if (!token) return null;
  return accountApi(path, { ...options, token });
}

function rememberSubmission(date, locationId, response, { silent = false } = {}) {
  const existing = dailyPins.get(date) || { date, locations: {} };
  existing.locations[locationId] = {
    mine: response.stored.guess,
    friends: response.friends || [],
  };
  if (response.best) existing.bests = { ...(existing.bests || {}), [locationId]: response.best };
  dailyPins.set(date, existing);
  if (silent) return response;
  if (response.progressionAward) {
    progressionAwards.set(date, response.progressionAward);
    // The worker returns the award once, so persist it per day: a later
    // page session (reload, relaunch, second look) still shows it.
    try { localStorage.setItem('woe-progression-award-v1', JSON.stringify({ date, award: response.progressionAward })); } catch { /* best effort */ }
    window.dispatchEvent(new CustomEvent('daily-progression-award', { detail: { date, award: response.progressionAward } }));
  }
  window.dispatchEvent(new CustomEvent('daily-friend-pins', {
    detail: { date, locationId, ...existing.locations[locationId], stored: response.stored },
  }));
  return response;
}

export function progressionAwardFor(date) {
  const live = progressionAwards.get(date);
  if (live) return live;
  try {
    const stored = JSON.parse(localStorage.getItem('woe-progression-award-v1') || 'null');
    if (stored && stored.date === date && stored.award) return stored.award;
  } catch { /* best effort */ }
  return null;
}

export function cachedFriendPins(date) {
  return dailyPins.get(date) || null;
}

// A durable queue of Daily submissions that could not reach the worker
// (signed out, or the request itself failed). Flushed whenever a session
// token becomes available; see flushPendingQueue.
function readQueue() {
  try {
    const parsed = JSON.parse(localStorage.getItem(FRIEND_QUEUE_KEY) || 'null');
    return Array.isArray(parsed?.entries) ? parsed.entries : [];
  } catch { return []; }
}

function writeQueue(entries) {
  try { localStorage.setItem(FRIEND_QUEUE_KEY, JSON.stringify({ _v: 1, entries })); } catch { /* best effort */ }
}

function enqueuePending(entry) {
  const entries = readQueue().filter((e) => !(e.date === entry.date && e.slot === entry.slot));
  entries.push(entry);
  writeQueue(entries);
}

function dequeuePending(date, slot) {
  const entries = readQueue();
  const next = entries.filter((e) => !(e.date === date && e.slot === slot));
  if (next.length !== entries.length) writeQueue(next);
}

async function postGuess(entry, token) {
  const body = {
    date: entry.date,
    slot: entry.slot,
    locationId: entry.locationId,
    guess: entry.guess,
    distanceKm: entry.distanceKm,
    score: entry.score,
    deviceId: readAccountSession().deviceId,
  };
  return accountApi('/v1/daily/guesses', { method: 'POST', body, token });
}

export async function submitDailyGuess(result, slot) {
  const date = state.daily?.date;
  const locationId = state.daily?.ids?.[slot];
  if (!result?.guess || !date || !locationId) return null;
  const entry = {
    date, slot, locationId,
    guess: { lat: result.guess.lat, lng: result.guess.lng },
    distanceKm: result.distance,
    score: result.score,
  };
  const token = sessionToken();
  if (!token) {
    enqueuePending(entry);
    return null;
  }
  try {
    const response = await postGuess(entry, token);
    dequeuePending(date, slot);
    return rememberSubmission(date, locationId, response);
  } catch (error) {
    if (error?.code === 'GUESS_LOCKED' && error.data?.stored) {
      dequeuePending(date, slot);
      return rememberSubmission(date, locationId, error.data);
    }
    enqueuePending(entry);
    return null;
  }
}

// Pack openings award XP on the worker, keyed by the pack's own id. The
// submission rides the same durable-queue pattern as the Daily guesses
// above: a tear never waits on the network, and a queued opening retries
// on the next flush. The worker inserts with INSERT OR IGNORE on the pack
// id, so a resubmission awards nothing the second time.
function readPackQueue() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PACK_QUEUE_KEY) || 'null');
    return Array.isArray(parsed?.entries) ? parsed.entries : [];
  } catch { return []; }
}

function writePackQueue(entries) {
  try { localStorage.setItem(PACK_QUEUE_KEY, JSON.stringify({ _v: 1, entries })); } catch { /* best effort */ }
}

async function postPackOpen(packId, token) {
  return accountApi('/v1/pack/open', { method: 'POST', body: { packId }, token });
}

export async function submitPackOpen(packId) {
  if (typeof packId !== 'string' || !packId) return null;
  if (!readPackQueue().includes(packId)) writePackQueue([...readPackQueue(), packId]);
  const token = sessionToken();
  if (!token) return null;
  try {
    const response = await postPackOpen(packId, token);
    writePackQueue(readPackQueue().filter((id) => id !== packId));
    return response;
  } catch {
    return null; // stays queued for the next flush
  }
}

export async function flushPackQueue() {
  const token = sessionToken();
  if (!token) return;
  for (const packId of readPackQueue()) {
    try {
      await postPackOpen(packId, token);
      writePackQueue(readPackQueue().filter((id) => id !== packId));
    } catch { /* stays queued for the next flush */ }
  }
}

// Sends every queued submission now that a session token exists. Today's
// entries reuse the normal side effects (progression award, friend pins);
// past entries (yesterday's, carried signed-out) submit quietly. A date the
// worker rejects as too old (INVALID_DAILY_DATE), or already stored, is
// dropped; anything else stays queued for the next flush.
export async function flushPendingQueue() {
  const token = sessionToken();
  if (!token) return;
  await flushPackQueue();
  const entries = readQueue();
  if (!entries.length) return;
  const today = localDateKey();
  for (const entry of entries) {
    const silent = entry.date !== today;
    try {
      const response = await postGuess(entry, token);
      dequeuePending(entry.date, entry.slot);
      rememberSubmission(entry.date, entry.locationId, response, { silent });
    } catch (error) {
      if (error?.code === 'GUESS_LOCKED' && error.data?.stored) {
        dequeuePending(entry.date, entry.slot);
        rememberSubmission(entry.date, entry.locationId, error.data, { silent });
      } else if (error?.code === 'INVALID_DAILY_DATE') {
        dequeuePending(entry.date, entry.slot);
      }
      // any other failure (offline, timeout, ...) leaves the entry queued
    }
  }
}

export async function fetchFriendPins(date) {
  let response = null;
  try {
    response = await request(`/v1/daily/friends?${new URLSearchParams({ date })}`);
  } catch {
    response = null;
  }
  if (response) {
    dailyPins.set(date, response);
    return response;
  }
  // failed or empty: fall back to whatever was cached for this date
  return dailyPins.get(date) || null;
}

// Whole-day friend results for one date and game, behind the worker's spoiler
// rule (a friend's result for D comes back only once the viewer finished D;
// otherwise the summary says finished:false and lists no one). Never touches
// the round-by-round pins cache. Null when signed out or the request fails.
export async function fetchDayResults(game, date) {
  const path = game === 'sketch' ? '/v1/daily/draw/friends' : '/v1/daily/friends';
  try {
    const response = await request(`${path}?${new URLSearchParams({ date, scope: 'day' })}`);
    return (game === 'sketch' ? response : response?.day) || null;
  } catch {
    return null;
  }
}

export async function backfillToday() {
  if (!sessionToken() || state.daily?.date !== localDateKey()) return [];
  const results = state.daily.results || [];
  return Promise.all(results.map((result, slot) => submitDailyGuess(result, slot)));
}

export function listFriends() {
  return request('/v1/friends').then((data) => {
    if (data?.me) rememberTopFriends(data.me.topFriendIds);
    if (data?.requests && Number.isFinite(data.requests.unseen)) setUnseenRequests(data.requests.unseen);
    return data;
  });
}

// The unseen-requests badge count (incoming requests plus acceptances not yet
// seen). One cached number feeds the Passport Friends edge and the Home
// Passport button; every change is announced so each paints itself.
let unseenRequests = 0;
let summaryAt = 0;
let summaryLoad = null;
const SUMMARY_THROTTLE_MS = 60 * 1000;

export function unseenRequestCount() { return unseenRequests; }

export function setUnseenRequests(count) {
  const next = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (next === unseenRequests) return;
  unseenRequests = next;
  window.dispatchEvent(new CustomEvent('friend-requests-unseen', { detail: { count: next } }));
}

// Once a minute at most, and never signed out. A worker that predates the
// route answers 404, which reads as zero, so any deploy order is safe.
export async function refreshRequestsSummary({ force = false } = {}) {
  if (!sessionToken()) { setUnseenRequests(0); return 0; }
  if (summaryLoad) return summaryLoad;
  if (!force && Date.now() - summaryAt < SUMMARY_THROTTLE_MS) return unseenRequests;
  summaryAt = Date.now();
  summaryLoad = request('/v1/friends/requests/summary')
    .then((data) => { setUnseenRequests(Number(data?.unseen) || 0); return unseenRequests; })
    .catch(() => { setUnseenRequests(0); return 0; })
    .finally(() => { summaryLoad = null; });
  return summaryLoad;
}

let badgeWired = false;
// App start, back to visible, and (called by the Passport) on close.
export function startRequestsBadge() {
  if (badgeWired || typeof document === 'undefined') return;
  badgeWired = true;
  refreshRequestsSummary();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshRequestsSummary();
  });
}

export function lookupFriend(handle) {
  return request('/v1/friends/lookup', { method: 'POST', body: { handle } });
}

export function sendFriendRequest(target) {
  return request('/v1/friends/requests', { method: 'POST', body: { target } });
}

export function acceptFriendRequest(requestId) {
  return request('/v1/friends/requests/accept', { method: 'POST', body: { requestId } });
}

export function declineFriendRequest(requestId) {
  return request('/v1/friends/requests/decline', { method: 'POST', body: { requestId } });
}

export function cancelFriendRequest(requestId) {
  return request('/v1/friends/requests/cancel', { method: 'POST', body: { requestId } });
}

// Opening the Friends page clears the badge: the client zeroes it at once and
// does not wait for the stamp to land.
export function markRequestsSeen() {
  setUnseenRequests(0);
  return request('/v1/friends/requests/seen', { method: 'POST', body: {} }).catch(() => null);
}

function accountKey() {
  const session = readAccountSession();
  return session?.accountId || session?.sessionToken || '';
}

function rememberTopFriends(value) {
  if (!Array.isArray(value)) return cachedTopFriendIds();
  topFriends = value.filter((id) => typeof id === 'string' && id);
  topFriendsKey = accountKey();
  return [...topFriends];
}

export function cachedTopFriendIds() {
  return topFriends && topFriendsKey === accountKey() ? [...topFriends] : [];
}

// Reads the one stored list through the friends payload (and its cache) when
// a surface needs pins before the friends page has loaded them.
export async function loadTopFriends() {
  if (!sessionToken()) return [];
  if (topFriends && topFriendsKey === accountKey()) return [...topFriends];
  if (topFriendsLoad) return topFriendsLoad;
  topFriendsLoad = listFriends()
    .then((data) => rememberTopFriends(data?.me?.topFriendIds))
    .catch(() => cachedTopFriendIds())
    .finally(() => { topFriendsLoad = null; });
  return topFriendsLoad;
}

// Writes the ordered list (append to pin, filter to unpin) through the profile
// endpoint and keeps the cache on the server's answer, never a local guess.
export async function saveTopFriends(ids) {
  const response = await request('/v1/friends/profile', { method: 'POST', body: { topFriendIds: ids } });
  return rememberTopFriends(response?.me?.topFriendIds);
}

export function updateProfile(profile) {
  return request('/v1/friends/profile', { method: 'POST', body: profile });
}

export async function saveHandle(handle) {
  const response = await request('/v1/friends/handle', { method: 'POST', body: { handle } });
  if (ownProfile && response?.handle) ownProfile.handle = response.handle;
  return response;
}

export function createInvite() {
  return request('/v1/friends/invites', { method: 'POST' });
}

export function getPersonalInvite() {
  return request('/v1/friends/personal-invite', { method: 'POST' });
}

export function resetPersonalInvite() {
  return request('/v1/friends/personal-invite/reset', { method: 'POST' });
}

export function previewInvite(token) {
  return request('/v1/friends/invites/preview', { method: 'POST', body: { token } });
}

export function acceptInvite(token) {
  return request('/v1/friends/invites/accept', { method: 'POST', body: { token } });
}

export function removeFriend(friendId) {
  return request('/v1/friends/remove', { method: 'POST', body: { friendId } });
}

// Every own-profile load refreshes the seal colour the Sketch line reads.
export async function progression() {
  const profile = await request('/v1/progression');
  if (profile) {
    ownProfile = profile;
    syncDrawInk(profile.loadout, profile.displayName);
  }
  return profile;
}

export function cachedOwnProfile() {
  return ownProfile;
}

// The customizer knows the loadout it just saved; fold it into the cached
// profile (when one has loaded) and mirror the seal exactly as progression()
// does. Nothing is applied before a successful save, and nothing persists.
export function applyOwnLoadout(loadout, displayName) {
  if (!ownProfile) return null;
  ownProfile.loadout = { ...(ownProfile.loadout || {}), ...(loadout || {}) };
  if (displayName) ownProfile.displayName = displayName;
  syncDrawInk(ownProfile.loadout, ownProfile.displayName);
  return ownProfile;
}

export function friendProgression(friendId) {
  return request(`/v1/progression/friend?${new URLSearchParams({ friendId })}`);
}

export function updateLoadout(loadout) {
  return request('/v1/progression/loadout', { method: 'POST', body: loadout });
}
