// Daily Sketch selection and session persistence. Selection has no DOM
// dependency: it must be identical on every device for a given date.
import { dayNumber, hashSeed, randomFrom } from '../daily.js';
import { formatDailyDate, localDateKey, SKETCH_SHARE_LINE } from '../core/format.js';
import { recordSketchProgressionAward } from './sketch-awards.js';

export const DRAW_SEED_VERSION = 'draw-v1';
// The worker's daily_draw_sessions storage validates seedVersion as an
// integer (used only to detect a pool deploy mid-session); it is unrelated
// to DRAW_SEED_VERSION, which seeds the deterministic selection shuffle.
export const DAILY_DRAW_SESSION_VERSION = 1;
export const DAILY_DRAW_ROUNDS = 5;
export const DAILY_DRAW_POINT_LIMIT = 800;
const RECENT_DAYS = 29;
const DRAW_SESSION_KEY = 'where-on-earth-daily-draw-v1';
const DRAW_LAST_SAVE_KEY = 'where-on-earth-daily-draw-last-save-v1';

function eligible(target) { return Boolean(target?.id) && target.eligible !== false; }
function isState(target) { return target?.source === 'state' || /^state:US[-:]/.test(target?.id || ''); }

// Match the Pin Daily's one stable seeded shuffle. Do not random-sort: that
// is not deterministic across engines.
export function dailyDrawQueue(targets, seedVersion = DRAW_SEED_VERSION) {
  const queue = targets.filter(eligible).slice();
  const random = randomFrom(hashSeed(`draw-pool-${seedVersion}`));
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  return queue;
}

function picksForDay(queue, day, recentIds) {
  if (!queue.length) return [];
  const start = ((DAILY_DRAW_ROUNDS * day % queue.length) + queue.length) % queue.length;
  const result = [];
  let cursor = start;
  let stateUsed = false;
  for (let slot = 0; slot < DAILY_DRAW_ROUNDS; slot++) {
    let pick = null;
    for (let offset = 0; offset < queue.length; offset++) {
      const item = queue[(cursor + offset) % queue.length];
      if (recentIds.has(item.id) || result.some((chosen) => chosen.id === item.id) || (stateUsed && isState(item))) continue;
      pick = item; cursor = (cursor + offset + 1) % queue.length; break;
    }
    // Same Daily fallback: shrink the historical exclusion, never duplicate a
    // target inside the five-round session.
    if (!pick) {
      for (let offset = 0; offset < queue.length; offset++) {
        const item = queue[(cursor + offset) % queue.length];
        if (result.some((chosen) => chosen.id === item.id) || (stateUsed && isState(item))) continue;
        pick = item; cursor = (cursor + offset + 1) % queue.length; break;
      }
    }
    if (!pick) break;
    result.push(pick);
    stateUsed ||= isState(pick);
  }
  return result;
}

export function dailyDrawTargets(date, targets, seedVersion = DRAW_SEED_VERSION, servedIds = []) {
  const queue = dailyDrawQueue(targets, seedVersion);
  const currentDay = dayNumber(date);
  const served = new Set(servedIds);
  if (currentDay < 0) return picksForDay(queue, currentDay, served);
  const history = [];
  for (let day = 0; day < currentDay; day++) {
    const recentIds = new Set(history.flatMap((picks) => picks.map((item) => item.id)));
    history.push(picksForDay(queue, day, recentIds));
    if (history.length > RECENT_DAYS) history.shift();
  }
  return picksForDay(queue, currentDay, new Set([...history.flatMap((picks) => picks.map((item) => item.id)), ...served]));
}

export function dailyDrawIds(date, targets, seedVersion = DRAW_SEED_VERSION, servedIds = []) {
  return dailyDrawTargets(date, targets, seedVersion, servedIds).map((target) => target.id);
}

// A stored session can name a target that has since left the pool (a
// quarantined extent, for example). Heal it by dealing the day's own picks
// into the missing slots, in order, and report which slots changed so the
// caller can drop rounds played against the removed targets. Returns null
// when every stored id is still in the pool.
export function healSessionTargetIds(storedIds, targets, date, servedIds = []) {
  const inPool = new Set(targets.map((target) => target.id));
  if (storedIds.every((id) => inPool.has(id))) return null;
  const kept = new Set(storedIds.filter((id) => inPool.has(id)));
  const substitutes = dailyDrawIds(date, targets, DRAW_SEED_VERSION, servedIds).filter((id) => !kept.has(id));
  const ids = storedIds.map((id) => (inPool.has(id) ? id : substitutes.shift()));
  const replacedSlots = storedIds.flatMap((id, slot) => (ids[slot] === id ? [] : [slot]));
  return { ids, replacedSlots };
}

export function normalizeDrawing(points) {
  if (!Array.isArray(points)) return [];
  return points.slice(0, DAILY_DRAW_POINT_LIMIT).flatMap((point) => {
    const lon = Number(point?.[0]); const lat = Number(point?.[1]);
    return Number.isFinite(lon) && Number.isFinite(lat) ? [[Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]] : [];
  });
}

export function sketchShareText({ date, rounds = [], total }) {
  const scores = rounds.map((round) => Math.round(Number(round?.total ?? round?.score?.total ?? round) || 0));
  const finalTotal = total == null ? scores.reduce((sum, value) => sum + value, 0) : Math.round(Number(total) || 0);
  return [`I scored ${finalTotal.toLocaleString()} on`, SKETCH_SHARE_LINE, '', formatDailyDate(date), scores.map((score) => score >= 1000 ? '1K' : String(score)).join(' | ')].join('\n');
}

// Splits a live score into the location/shape/size point budget the worker's
// daily_draw_sessions storage requires (each 0-1000, summing to total). The
// live reveal shows totalDrawScore's single weighted total; this recomputes
// the same 0.40/0.35/0.25 weights as three parts that add up exactly, which
// can differ from the live total by a point or two of independent rounding.
export function drawRoundPoints(score) {
  // Stored rounds carry the raw component scores on the same 0 to 1000
  // scale the live reveal displays, plus the weighted total (Location
  // 40, Shape 35, Size 25). An earlier shape stored each component
  // pre-scaled to its weighted share; displayRoundComponents in
  // draw-scoring.js unscales those legacy rounds when they are shown.
  const location = score.displayed?.location ?? Math.round(1000 * score.proximity);
  const shape = score.displayed?.shape ?? Math.round(1000 * score.shape);
  const size = score.displayed?.size ?? Math.round(1000 * score.size);
  const total = Number.isFinite(score.total)
    ? score.total
    : Math.round(0.40 * location + 0.35 * shape + 0.25 * size);
  return { location, shape, size, total };
}

export function sketchState(session, lastSave = null) {
  const rounds = Array.isArray(session?.rounds) ? session.rounds : [];
  const completed = Boolean(session?.completedAt || session?.completed_at || session?.completed);
  const total = Number(session?.total ?? session?.totalScore ?? session?.total_score) || 0;
  const state = completed
    ? { kind: 'complete', rounds: 5, total }
    : rounds.length ? { kind: 'progress', rounds: Math.min(rounds.length, 5), total }
      : { kind: 'new', rounds: 0, total: 0 };
  if (lastSave && lastSave.outcome !== 'saved') return { ...state, deviceOnly: true, saveNote: lastSave.note };
  return session?.syncPending ? { ...state, deviceOnly: true } : state;
}

// The outcome of the most recent server save attempt, kept apart from the
// session record so a save that never produced a storable session still
// leaves a trace. Holds no token, drawing, or account data. The Daily hub
// shows its note on the Sketch card until a later save succeeds.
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

function localSessions() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAW_SESSION_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}

function localSession(date) { return localSessions()[date] || null; }

// The hub can describe today's Sketch entirely from this device before any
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

function recentServedIds(date) {
  const end = new Date(`${date}T12:00:00`);
  const sessions = localSessions();
  const ids = [];
  for (let offset = 1; offset <= RECENT_DAYS; offset++) {
    const prior = new Date(end); prior.setDate(end.getDate() - offset);
    const session = sessions[prior.toISOString().slice(0, 10)];
    if (session?.startedAt || session?.started_at) ids.push(...(session.targetIds || session.targets || []));
  }
  return ids;
}

// Every target any account was served in the 29 days before `date`, from
// the worker. Local history alone misses days this device skipped, and the
// replay in dailyDrawTargets misses days dealt from an older pool; either
// gap lets two players' picks for the same date diverge. Cached per date
// for the page session; a failed or slow fetch is not cached and yields [].
const sharedServedByDate = new Map();

export async function fetchSharedServedIds(date) {
  if (sharedServedByDate.has(date)) return sharedServedByDate.get(date);
  const [{ accountApi: api }, { readAccountSession: readSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readSession()?.sessionToken;
  if (!token) return [];
  const response = await api(`/v1/daily/draw/recent-served?${new URLSearchParams({ date })}`, { token, timeoutMs: 3000 });
  const ids = Array.isArray(response?.targetIds) ? response.targetIds.filter((id) => typeof id === 'string') : [];
  sharedServedByDate.set(date, ids);
  return ids;
}

// The served set Sketch deals against: this device's own history merged with
// the shared history. Falls back to local-only rather than blocking play.
export async function sketchServedIds(date, fetchShared = fetchSharedServedIds) {
  let shared = [];
  try { shared = (await fetchShared(date)) || []; } catch { shared = []; }
  return [...new Set([...recentServedIds(date), ...shared])];
}

export function saveLocalSession(session) {
  if (!session?.date) return session;
  try {
    const sessions = localSessions();
    // Another surface can save while this one is open. Keep every persisted
    // round from that newer record instead of replacing it with this stale one.
    const saved = mergeSessions(sessions[session.date], session);
    if (session.syncPending) saved.syncPending = true;
    else delete saved.syncPending;
    sessions[session.date] = saved;
    localStorage.setItem(DRAW_SESSION_KEY, JSON.stringify(sessions));
    return saved;
  } catch { /* local storage is optional, like Pin's storage wrapper. */ }
  return session;
}

function withSyncPending(session, pending) {
  if (!session) return session;
  const { syncPending, ...rest } = session;
  return pending ? { ...rest, syncPending: true } : rest;
}

function mergeSessions(local, remote) {
  if (!local) return remote;
  if (!remote) return local;
  const rounds = new Map();
  for (const round of [...(remote.rounds || []), ...(local.rounds || [])]) rounds.set(Number(round.slot), round);
  return {
    ...remote,
    ...local,
    targetIds: local.targetIds || remote.targetIds || remote.targets,
    rounds: [...rounds.values()].sort((a, b) => Number(a.slot) - Number(b.slot)),
    completedAt: local.completedAt || local.completed_at || remote.completedAt || remote.completed_at,
    total: local.total ?? remote.total ?? remote.totalScore ?? remote.total_score,
  };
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

export async function fetchSketchSessions() {
  const { isSignedIn, readAccountSession } = await import('../account/session.js');
  if (!isSignedIn()) return [];
  const { accountApi } = await import('../account/api.js');
  const response = await accountApi('/v1/daily/draw/sessions', { token: readAccountSession()?.sessionToken });
  return Array.isArray(response?.sessions) ? response.sessions : [];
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
      // A concurrent first open established a different canonical day. Its
      // ids are safe to adopt before any round has been drawn.
      if (error?.code === 'DRAW_SESSION_LOCKED' && error?.data?.session?.targetIds) {
        return saveLocalSession(withSyncPending(error.data.session, false));
      }
      recordSketchSave(session?.date, 'failed', saveFailureNote(error));
      return saveLocalSession(withSyncPending(session, true));
    }
  }
}

export async function fetchDailyDrawFriends(date) {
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
  const response = await api(`/v1/daily/draw/canonical?${new URLSearchParams({ date })}`, { timeoutMs: 3000 });
  return Array.isArray(response?.targetIds) && response.targetIds.length === DAILY_DRAW_ROUNDS
    ? response.targetIds.filter((id) => typeof id === 'string') : null;
}


// Called by the Daily hub after its Draw pool has loaded. Existing target ids
// always win, so a pool deploy cannot change an already-started local day.
export async function openDailySketch({ date, targets }) {
  resetDailySketchIfRequested(date);
  let stored = await getDailyDrawSession(date);
  // A completed day opened again is a review, not a finish: onResults below
  // must not re-save, re-award a postcard, or re-advance the streak.
  const alreadyComplete = Boolean(stored?.completedAt || stored?.completed_at || stored?.complete);
  const byId = new Map(targets.map((target) => [target.id, target]));
  const storedIds = stored?.targetIds || stored?.targets;
  let canonicalIds = null;
  if (!storedIds) {
    try { canonicalIds = await fetchCanonicalDrawIds(date); } catch { /* Seed locally when offline. */ }
  }
  let ids = storedIds || canonicalIds || dailyDrawIds(date, targets, DRAW_SEED_VERSION, await sketchServedIds(date));
  // Only an unfinished session heals. A completed day stands as played,
  // even if one of its targets later leaves the pool.
  const unfinished = stored && !stored.completedAt && !stored.completed_at && !stored.complete;
  const healed = unfinished && ids.some((id) => !byId.has(id))
    ? healSessionTargetIds(ids, targets, date, await sketchServedIds(date)) : null;
  if (healed) ids = healed.ids;
  let session = stored || {
    date,
    seedVersion: DAILY_DRAW_SESSION_VERSION,
    targetIds: ids,
    rounds: [],
    startedAt: new Date().toISOString(),
  };
  if (healed) {
    const dropped = new Set(healed.replacedSlots);
    session = {
      ...session,
      targetIds: ids,
      rounds: (session.rounds || []).filter((round) => !dropped.has(Number(round.slot))),
    };
  }
  session = await syncDailySketchOnOpen(session, !stored || healed || session.syncPending);
  // A simultaneous first writer may lose the canonical insert. The worker
  // returns the winning ids, which we adopt before the player can draw.
  if (!stored && session?.targetIds?.join('\u0000') !== ids.join('\u0000')) ids = session.targetIds;
  const selected = ids.map((id) => byId.get(id)).filter(Boolean);
  if (selected.length !== DAILY_DRAW_ROUNDS) throw new Error('Sketch targets are unavailable');
  let friendsPromise = null;
  const loadFriends = () => friendsPromise ||= fetchDailyDrawFriends(date);
  const { startDailyDrawSession } = await import('./draw-mode.js');
  return startDailyDrawSession(selected, {
    // Each entry carries its stored points so the results screen's round
    // viewer can redraw the round, signed in or local-only alike.
    results: (session.rounds || []).sort((a, b) => Number(a.slot) - Number(b.slot)).map((round) => ({ target: selected[round.slot], score: round.score || round, slot: round.slot, points: round.points || [] })),
    onRound: async ({ target, score, drawing, round }) => {
      const slot = round - 1;
      const record = { slot, points: normalizeDrawing(drawing), ...drawRoundPoints(score) };
      session = { ...session, rounds: [...(session.rounds || []).filter((item) => item.slot !== slot), record] };
      session = await saveDailyDrawSession(session);
      window.dispatchEvent(new CustomEvent('sketch-place-bests'));
    },
    onResults: async (results) => {
      if (alreadyComplete) return; // Reviewing a finished day must not refire completion.
      const total = results.reduce((sum, result) => sum + result.score.total, 0);
      session = { ...session, complete: true, completedAt: new Date().toISOString(), total };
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
    loadFriendSession: async (friend) => ({
      total: friend.total,
      rounds: [...(friend.rounds || [])].sort((a, b) => a.slot - b.slot),
    }),
    onInvite: () => import('../account/sheet.js').then(({ openAccountSheet }) => openAccountSheet()).catch(() => {}),
  });
}
