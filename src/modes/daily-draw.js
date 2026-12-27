// Daily Sketch selection and session persistence. Selection has no DOM
// dependency: it must be identical on every device for a given date.
import { formatDailyDate, localDateKey, SKETCH_SHARE_LINE } from '../core/format.js';
import { recordSketchProgressionAward } from './sketch-awards.js';
import { SKETCH_SCORE_VERSION, storedSketchVersion } from '../game/draw-scoring.js';

// The worker validates this integer with each saved Sketch session.
export const DAILY_DRAW_SESSION_VERSION = 1;
export const DAILY_DRAW_ROUNDS = 5;
const DRAW_SESSION_KEY = 'where-on-earth-daily-draw-v1';
const DRAW_LAST_SAVE_KEY = 'where-on-earth-daily-draw-last-save-v1';


export function normalizeDrawing(points) {
  if (!Array.isArray(points)) return [];
  return points.flatMap((point) => {
    const lon = Number(point?.[0]); const lat = Number(point?.[1]);
    return Number.isFinite(lon) && Number.isFinite(lat) ? [[Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]] : [];
  });
}

export function sketchShareText({ date, rounds = [], total }) {
  const scores = rounds.map((round) => Math.round(Number(round?.total ?? round?.score?.total ?? round) || 0));
  const finalTotal = total == null ? scores.reduce((sum, value) => sum + value, 0) : Math.round(Number(total) || 0);
  return [`I scored ${finalTotal.toLocaleString()} on`, SKETCH_SHARE_LINE, '', formatDailyDate(date), scores.map((score) => score >= 1000 ? '1K' : String(score)).join(' | ')].join('\n');
}

// A session total is a cache of its rounds, never an authority over them.
// Keep the legacy fallback only for records that predate stored rounds.
export function drawSessionTotal(session) {
  if (Array.isArray(session?.rounds)) {
    return session.rounds.reduce((sum, round) => {
      const total = Number(round?.total ?? round?.score?.total ?? round);
      return sum + (Number.isFinite(total) ? total : 0);
    }, 0);
  }
  return Number(session?.total ?? session?.totalScore ?? session?.total_score) || 0;
}

function withDerivedSessionTotal(session) {
  return session ? { ...session, total: drawSessionTotal(session) } : session;
}

// Splits a live score into the location/shape/size point budget the worker's
// daily_draw_sessions storage requires (each 0-1000, summing to total). The
// live reveal shows totalDrawScore's single weighted total; this recomputes
// the same 0.50/0.30/0.20 weights as three parts that add up exactly, which
// can differ from the live total by a point or two of independent rounding.
export function drawRoundPoints(score) {
  // Stored rounds carry the raw component scores on the same 0 to 1000
  // scale the live reveal displays, plus the weighted total (Location
  // 50, Shape 30, Size 20). An earlier shape stored each component
  // pre-scaled to its weighted share; displayRoundComponents in
  // draw-scoring.js unscales those legacy rounds when they are shown.
  const location = score.displayed?.location ?? Math.round(1000 * score.proximity);
  const shape = score.displayed?.shape ?? Math.round(1000 * score.shape);
  const size = score.displayed?.size ?? Math.round(1000 * score.size);
  const total = Number.isFinite(score.total)
    ? score.total
    : Math.round(0.50 * location + 0.30 * shape + 0.20 * size);
  return { location, shape, size, total };
}

// The stored record of one played round. The score version is stamped on
// every stored round; a round without it reads as version 1
// (draw-scoring.js storedSketchVersion). A live score always carries the
// version the scorer used; a bare one is stamped with the current version.
export function sketchRoundRecord(slot, points, score) {
  return { slot, points, ...drawRoundPoints(score), scoreVersion: score.scoreVersion ?? SKETCH_SCORE_VERSION };
}

export function sketchState(session, lastSave = null) {
  const rounds = Array.isArray(session?.rounds) ? session.rounds : [];
  const completed = rounds.length >= 5 && Boolean(session?.completedAt || session?.completed_at || session?.completed || session?.complete);
  const total = drawSessionTotal(session);
  const state = completed
    ? { kind: 'complete', rounds: 5, total }
    : rounds.length ? { kind: 'progress', rounds: Math.min(rounds.length, 5), total }
      : { kind: 'new', rounds: 0, total: 0 };
  if (lastSave && lastSave.outcome !== 'saved') return { ...state, deviceOnly: true, saveNote: lastSave.note };
  return session?.syncPending ? { ...state, deviceOnly: true } : state;
}

// The outcome of the most recent server save attempt, kept apart from the
// session record so a save that never produced a storable session still
// leaves a trace. Holds no token, drawing, or account data.
function recordSketchSave(date, outcome, note = '') {
  try {
    localStorage.setItem(DRAW_LAST_SAVE_KEY, JSON.stringify({ at: new Date().toISOString(), date: date || localDateKey(), outcome, note }));
  } catch { /* Local storage is optional. */ }
}

export function readSketchLastSave(date) {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAW_LAST_SAVE_KEY) || 'null');
    return saved?.date === date ? saved : null;
  } catch { return null; }
}

function saveFailureNote(error) {
  return [error?.code || 'UNKNOWN', error?.status || ''].filter(Boolean).join(' ').replace(/[^\w ]/g, '').slice(0, 40);
}

// Past drawings are not kept (Sean, 2026-12-11: no past-day Sketch
// gallery). Points live only for the player's current local day, where
// results and friends need them; scores, components, totals, and every
// other field of a past session stay exactly as stored.
export function stripPastSketchPoints(sessions, today = localDateKey()) {
  let changed = false;
  for (const [date, session] of Object.entries(sessions || {})) {
    if (date >= today || !Array.isArray(session?.rounds)) continue;
    for (const round of session.rounds) {
      if (Array.isArray(round?.points) && round.points.length) { round.points = []; changed = true; }
    }
  }
  return changed;
}

function localSessions() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAW_SESSION_KEY) || '{}');
    const sessions = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    // Strip on read and persist at once, so an old drawing does not sit in
    // storage waiting for the next save.
    if (stripPastSketchPoints(sessions)) localStorage.setItem(DRAW_SESSION_KEY, JSON.stringify(sessions));
    return sessions;
  } catch { return {}; }
}

// True once this device holds any Daily Sketch round. A freshly dealt, still
// empty day does not count, so opening the Daily never hides its own card.
export function hasLocalDailyDrawHistory() {
  return Object.values(localSessions()).some((session) => (session?.rounds || []).length > 0);
}

function localSession(date) { return withDerivedSessionTotal(localSessions()[date] || null); }

// Today's Sketch can be described entirely from this device before any
// account request settles. The remote read below merges into this record.
export function readLocalDailyDrawSession(date) { return localSession(date); }

export function resetDailySketchIfRequested(date, search = globalThis.location?.search || '') {
  if (new URLSearchParams(search).get('reset-today') !== '1') return false;
  try {
    const sessions = localSessions();
    delete sessions[date];
    localStorage.setItem(DRAW_SESSION_KEY, JSON.stringify(sessions));
  } catch { /* Local storage is optional, like Pin's storage wrapper. */ }
  if (search === (globalThis.location?.search || '')) {
    const url = new URL(globalThis.location.href);
    url.searchParams.delete('reset-today');
    globalThis.history?.replaceState?.(globalThis.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }
  return true;
}


export function saveLocalSession(session) {
  if (!session?.date) return session;
  try {
    const sessions = localSessions();
    // Another surface can save while this one is open. Keep every persisted
    // round from that newer record instead of replacing it with this stale one.
    const prior = sessions[session.date];
    // A different deal never merges: the incoming session is on the server
    // row, the prior one is a stale deal and its rounds must not come back.
    const saved = prior?.targetIds?.join('\u0000') === session.targetIds?.join('\u0000') || !prior
      ? mergeSessions(prior, session) : session;
    const derived = withDerivedSessionTotal(saved);
    if (session.syncPending) derived.syncPending = true;
    else delete derived.syncPending;
    sessions[session.date] = derived;
    stripPastSketchPoints(sessions);
    localStorage.setItem(DRAW_SESSION_KEY, JSON.stringify(sessions));
    return derived;
  } catch { /* local storage is optional, like Pin's storage wrapper. */ }
  return session;
}

function withSyncPending(session, pending) {
  if (!session) return session;
  const { syncPending, ...rest } = session;
  return pending ? { ...rest, syncPending: true } : rest;
}

function mergeSessions(local, remote) {
  if (!local) return withDerivedSessionTotal(remote);
  if (!remote) return withDerivedSessionTotal(local);
  const rounds = new Map();
  for (const round of [...(remote.rounds || []), ...(local.rounds || [])]) {
    // A round of a newer score version (rescored on the server) is not
    // replaced by this device's older-version copy of the same slot.
    const held = rounds.get(Number(round.slot));
    if (held && storedSketchVersion(held) > storedSketchVersion(round)) continue;
    rounds.set(Number(round.slot), round);
  }
  const mergedRounds = [...rounds.values()].sort((a, b) => Number(a.slot) - Number(b.slot));
  const merged = {
    ...remote,
    ...local,
    targetIds: local.targetIds || remote.targetIds || remote.targets,
    rounds: mergedRounds,
    completedAt: local.completedAt || local.completed_at || remote.completedAt || remote.completed_at,
    total: drawSessionTotal({ rounds: mergedRounds }),
  };
  // Invariant, enforced where every path merges: no five rounds, not complete.
  if (mergedRounds.length < DAILY_DRAW_ROUNDS) {
    delete merged.complete; delete merged.completed; delete merged.completedAt; delete merged.completed_at;
  }
  return merged;
}

export function dailyDrawNeedsSync(local, remote) {
  if (!local) return false;
  if (!remote) return true;
  const remoteRounds = new Map((remote.rounds || []).map((round) => [Number(round.slot), JSON.stringify(round)]));
  if ((local.rounds || []).some((round) => remoteRounds.get(Number(round.slot)) !== JSON.stringify(round))) return true;
  const localComplete = Boolean(local.completedAt || local.completed_at || local.complete);
  const remoteComplete = Boolean(remote.completedAt || remote.completed_at || remote.complete);
  return localComplete && !remoteComplete;
}

export async function syncDailySketchOnOpen(session, shouldSave, save = saveDailyDrawSession) {
  return shouldSave ? (await save(session)) || session : session;
}

// Keep the lane-1 contract isolated here. Session flow and writes land below.
export async function fetchSketchSession(date) {
  return getDailyDrawSession(date);
}

export async function getDailyDrawSession(date) {
  const [{ accountApi: api }, { readAccountSession: readSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readSession()?.sessionToken;
  const local = localSession(date);
  if (!token) return local ? saveLocalSession(withSyncPending(local, true)) : null;
  try {
    const response = await api(`/v1/daily/draw/session?date=${encodeURIComponent(date)}`, { token });
    // The worker answers { session: null } before the day's first save. That
    // wrapper is not a session: treating it as one made every signed-in open
    // start a dateless session the worker rejects.
    const remote = response?.session ? { ...response.session, bests: response.bests || {} } : null;
    const merged = mergeSessions(local, remote);
    return merged ? saveLocalSession(withSyncPending(merged, dailyDrawNeedsSync(local, remote))) : null;
  } catch {
    return local ? saveLocalSession(withSyncPending(local, true)) : null;
  }
}

export async function saveDailyDrawSession(session) {
  session = withDerivedSessionTotal(session);
  saveLocalSession(session);
  const [{ accountApi: api }, { readAccountSession: readSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readSession()?.sessionToken;
  if (!token) {
    recordSketchSave(session?.date, 'skipped', 'not signed in');
    return saveLocalSession(withSyncPending(session, true));
  }
  try {
    const response = await api('/v1/daily/draw/session', { method: 'POST', token, body: session });
    if (response?.progressionAward) recordSketchProgressionAward(session.date, response.progressionAward);
    recordSketchSave(session.date, 'saved');
    const merged = saveLocalSession(withSyncPending(mergeSessions(session, response?.session || null), false));
    if (response?.bests) merged.bests = response.bests;
    if (response?.newBestTargets) merged.newBestTargets = [...new Set([...(merged.newBestTargets || []), ...response.newBestTargets])];
    return merged;
  } catch {
    // The local record is the retry queue. Try once now without letting a
    // transient account failure reject the reveal path.
    try {
      const response = await api('/v1/daily/draw/session', { method: 'POST', token, body: session });
      if (response?.progressionAward) recordSketchProgressionAward(session.date, response.progressionAward);
      recordSketchSave(session.date, 'saved');
      const merged = saveLocalSession(withSyncPending(mergeSessions(session, response?.session || null), false));
      if (response?.bests) merged.bests = response.bests;
      if (response?.newBestTargets) merged.newBestTargets = [...new Set([...(merged.newBestTargets || []), ...response.newBestTargets])];
      return merged;
    } catch (error) {
      recordSketchSave(session?.date, 'failed', saveFailureNote(error));
      return saveLocalSession(withSyncPending(session, true));
    }
  }
}

// The worker returns a friend's Sketch for a date only once this player has a
// saved round for it. onRound starts the round save a moment before the reveal
// asks for friends, so the friends request waits for that save to settle.
let roundSaveInFlight = Promise.resolve();

export async function fetchDailyDrawFriends(date) {
  await roundSaveInFlight;
  const [{ accountApi: api }, { readAccountSession: readSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readSession()?.sessionToken;
  if (!token) return [];
  const response = await api(`/v1/daily/draw/friends?${new URLSearchParams({ date })}`, { token });
  return response?.friends || [];
}

// Public by design: canonical day ids are not account data, and guests need
// them too so a pool deploy cannot split the day between guests and members.
export async function fetchCanonicalDrawIds(date) {
  const { accountApi: api } = await import('../account/api.js');
  // This one request gates the whole game. A phone on a slow network needs
  // real time and one retry, not a 3 second cliff that bounces back home.
  let response;
  try { response = await api(`/v1/daily/draw/canonical?${new URLSearchParams({ date })}`, { timeoutMs: 15000 }); }
  catch { response = await api(`/v1/daily/draw/canonical?${new URLSearchParams({ date })}`, { timeoutMs: 15000 }); }
  return Array.isArray(response?.targetIds) && response.targetIds.length === DAILY_DRAW_ROUNDS
    ? response.targetIds.filter((id) => typeof id === 'string') : null;
}


// A finished prior day's Sketch, read straight from the worker. Unlike
// getDailyDrawSession this never merges into or writes the local record: the
// device strips past drawings (stripPastSketchPoints), and a review must not
// save, sync, award or re-open anything. Null when signed out, offline, or
// there is no session for the date. The worker answers it only for the viewer's
// own account, and friends for the date only for a viewer who played it.
export async function fetchPastDrawSession(date) {
  const [{ accountApi: api }, { readAccountSession: readSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readSession()?.sessionToken;
  if (!token) return null;
  try {
    const response = await api(`/v1/daily/draw/session?date=${encodeURIComponent(date)}`, { token });
    return response?.session ? { session: withDerivedSessionTotal(response.session), bests: response.bests || {} } : null;
  } catch { return null; }
}

// The hooks for a read-only review of `session` (a stored, completed day):
// the same results, friends and best-line loaders openDailySketch hands the
// review, and none of its writers (no onRound, no onResults, so completion
// never refires). `onLeave` is where the review's back pill returns to.
export function pastSketchHooks({ date, session, bests, selected, onLeave, friends = () => fetchDailyDrawFriends(date) }) {
  let friendsPromise = null;
  const loadFriends = () => friendsPromise ||= friends();
  const refreshFriends = () => { friendsPromise = null; return loadFriends(); };
  return {
    results: [...(session.rounds || [])].sort((a, b) => Number(a.slot) - Number(b.slot))
      .map((round) => ({ target: selected[round.slot], score: round.score || round, slot: round.slot, points: round.points || [] })),
    date,
    dateWord: 'Yesterday',
    onLeave,
    shareText: (results) => sketchShareText({ date, rounds: [...results].sort((a, b) => a.slot - b.slot), total: results.reduce((sum, result) => sum + result.score.total, 0) }),
    bestFor: (targetId) => bests?.[targetId] || null,
    isNewBest: () => false,
    onBests: null,
    friendRoundSummaries: async () => loadFriends(),
    friendDaySummaries: async () => loadFriends(),
    refreshFriends,
    loadFriendSession: async (friend) => ({
      total: drawSessionTotal(friend),
      rounds: [...(friend.rounds || [])].sort((a, b) => a.slot - b.slot),
    }),
    onInvite: () => import('../social/friends-page.js').then(({ openFriendsHome }) => openFriendsHome()).catch(() => {}),
  };
}

// Yesterday's session and friends, started when the Yesterday line paints: the
// line has just proven yesterday exists, so the tap opens warm (loading report
// 3.4 item 3). Held per date and consumed once by openPastDailySketch; the
// friends also land in the standings cache for a synchronous paint.
const pastPrefetch = new Map();

export function prefetchPastSketch(date) {
  if (!date || pastPrefetch.has(date)) return;
  const friends = fetchDailyDrawFriends(date).then(async (list) => {
    const { rememberDayFriends } = await import('./daily-draw-friends.js');
    rememberDayFriends(date, list);
    return list;
  });
  friends.catch(() => {});
  pastPrefetch.set(date, { session: fetchPastDrawSession(date), friends });
}

// Opens a finished prior day's standings and round review (the Yesterday
// group on the Sketch standings). Returns true once the review is up; throws
// when the day is not a complete stored session, so the caller can say so.
export async function openPastDailySketch({ date, targets, onLeave }) {
  const warm = pastPrefetch.get(date);
  pastPrefetch.delete(date);
  const stored = (warm && await warm.session.catch(() => null)) || await fetchPastDrawSession(date);
  const ids = stored?.session?.targetIds || stored?.session?.targets;
  const complete = Boolean(stored?.session?.completedAt || stored?.session?.completed_at || stored?.session?.complete);
  if (!stored || !complete || (stored.session.rounds || []).length < DAILY_DRAW_ROUNDS || !Array.isArray(ids) || ids.length !== DAILY_DRAW_ROUNDS) {
    throw new Error('Sketch is unavailable for this date');
  }
  const byId = new Map(targets.map((target) => [target.id, target]));
  const selected = ids.map((id) => byId.get(id));
  if (!selected.every(Boolean)) throw new Error('Sketch target is unavailable for this date');
  const { startDailyDrawSession } = await import('./draw-mode.js');
  return startDailyDrawSession(selected, pastSketchHooks({ date, session: stored.session, bests: stored.bests, selected, onLeave, ...(warm ? { friends: () => warm.friends.catch(() => fetchDailyDrawFriends(date)) } : {}) }));
}

// Called by the Daily Sketch launcher after its Draw pool has loaded. Existing target ids
// always win, so a pool deploy cannot change an already-started local day.
export async function openDailySketch({ date, targets }) {
  resetDailySketchIfRequested(date);
  // The canonical endpoint is the sole dealer. Do this before reading a
  // session so an offline open cannot resurrect or create a local deal.
  const canonicalIds = await fetchCanonicalDrawIds(date);
  if (!canonicalIds) throw new Error('Sketch is unavailable for this date');
  let stored = await getDailyDrawSession(date);
  const storedIds = stored?.targetIds || stored?.targets;
  // A local or remote session for a different deal is untrusted. Replacing
  // it drops its rounds, including completed stale sessions, before play.
  if (storedIds?.join('\u0000') !== canonicalIds.join('\u0000')) {
    stored = null;
    try { const all = localSessions(); delete all[date]; localStorage.setItem(DRAW_SESSION_KEY, JSON.stringify(all)); } catch {}
  }
  // A completed day opened again is a review, not a finish: onResults below
  // must not re-save, re-award a postcard, or re-advance the streak.
  // A completed flag without five rounds is a repair artifact, not a game.
  if (stored) {
    stored = withDerivedSessionTotal(stored);
    if ((stored.rounds || []).length < DAILY_DRAW_ROUNDS) {
      const { complete, completed, completedAt, completed_at, ...rest } = stored;
      stored = { ...rest, total: drawSessionTotal(rest) };
    }
  }
  const alreadyComplete = Boolean(stored?.completedAt || stored?.completed_at || stored?.complete);
  const byId = new Map(targets.map((target) => [target.id, target]));
  const ids = canonicalIds;
  let session = stored || {
    date,
    seedVersion: DAILY_DRAW_SESSION_VERSION,
    targetIds: ids,
    rounds: [],
    startedAt: new Date().toISOString(),
  };
  session = await syncDailySketchOnOpen(session, !stored || session.syncPending);
  const missing = ids.find((id) => !byId.has(id));
  if (missing) throw new Error(`Sketch target is unavailable: ${missing}`);
  const selected = ids.map((id) => byId.get(id));
  let friendsPromise = null;
  const loadFriends = () => friendsPromise ||= fetchDailyDrawFriends(date);
  const refreshFriends = () => { friendsPromise = null; return loadFriends(); };
  // The line is your seal colour: a device that has never loaded your
  // profile fetches it once (signed out, progression() is a no-op).
  import('../game/draw-ink.js').then(({ hasDrawInkMirror }) => hasDrawInkMirror() || import('../account/friends.js').then(({ progression }) => progression())).catch(() => {});
  const { startDailyDrawSession } = await import('./draw-mode.js');
  return startDailyDrawSession(selected, {
    // draw-mode cannot import this module (it would close a cycle), so the
    // first-Daily half of the explainer gate is decided here and handed over.
    // Past-day reviews never set it.
    firstDaily: !hasLocalDailyDrawHistory(),
    // Each entry carries its stored points so the results screen's round
    // viewer can redraw the round, signed in or local-only alike.
    results: (session.rounds || []).sort((a, b) => Number(a.slot) - Number(b.slot)).map((round) => ({ target: selected[round.slot], score: round.score || round, slot: round.slot, points: round.points || [] })),
    onRound: async ({ target, score, drawing, round }) => {
      const slot = round - 1;
      const record = sketchRoundRecord(slot, normalizeDrawing(drawing), score);
      session = { ...session, rounds: [...(session.rounds || []).filter((item) => item.slot !== slot), record] };
      const saving = saveDailyDrawSession(session);
      roundSaveInFlight = saving.then(() => {}, () => {});
      session = await saving;
      window.dispatchEvent(new CustomEvent('sketch-place-bests'));
    },
    onResults: async (results) => {
      if (alreadyComplete) return; // Reviewing a finished day must not refire completion.
      session = { ...session, complete: true, completedAt: new Date().toISOString() };
      session.total = drawSessionTotal(session);
      session = await saveDailyDrawSession(session);
      const { finishStreakForDate } = await import('./daily-streak.js');
      finishStreakForDate(date);
      const { awardSketchPostcards } = await import('../meta/passport-store.js');
      awardSketchPostcards(results, date, session.bests);
      window.dispatchEvent(new CustomEvent('sketch-progression-award', { detail: { date } }));
    },
    shareText: (results) => sketchShareText({ date, rounds: [...results].sort((a, b) => a.slot - b.slot), total: results.reduce((sum, result) => sum + result.score.total, 0) }),
    date,
    bestFor: (targetId) => session.bests?.[targetId] || null,
    isNewBest: (targetId) => (session.newBestTargets || []).includes(targetId),
    onBests: null,
    friendRoundSummaries: async () => loadFriends(),
    friendDaySummaries: async () => loadFriends(),
    refreshFriends,
    loadFriendSession: async (friend) => ({
      total: drawSessionTotal(friend),
      rounds: [...(friend.rounds || [])].sort((a, b) => a.slot - b.slot),
    }),
    onInvite: () => import('../social/friends-page.js').then(({ openFriendsHome }) => openFriendsHome()).catch(() => {}),
  });
}
