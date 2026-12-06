// Daily Sketch selection and session persistence. Selection has no DOM
// dependency: it must be identical on every device for a given date.
import { dayNumber, hashSeed, randomFrom } from '../daily.js';
import { SKETCH_SHARE_LINE } from '../core/format.js';

export const DRAW_SEED_VERSION = 'draw-v1';
// The worker's daily_draw_sessions storage validates seedVersion as an
// integer (used only to detect a pool deploy mid-session); it is unrelated
// to DRAW_SEED_VERSION, which seeds the deterministic selection shuffle.
export const DAILY_DRAW_SESSION_VERSION = 1;
export const DAILY_DRAW_ROUNDS = 5;
export const DAILY_DRAW_POINT_LIMIT = 800;
const RECENT_DAYS = 29;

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

export function dailyDrawTargets(date, targets, seedVersion = DRAW_SEED_VERSION) {
  const queue = dailyDrawQueue(targets, seedVersion);
  const currentDay = dayNumber(date);
  if (currentDay < 0) return picksForDay(queue, currentDay, new Set());
  const history = [];
  for (let day = 0; day <= currentDay; day++) {
    const recentIds = new Set(history.flatMap((picks) => picks.map((item) => item.id)));
    history.push(picksForDay(queue, day, recentIds));
    if (history.length > RECENT_DAYS) history.shift();
  }
  return history.at(-1);
}

export function dailyDrawIds(date, targets, seedVersion = DRAW_SEED_VERSION) {
  return dailyDrawTargets(date, targets, seedVersion).map((target) => target.id);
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
  return [SKETCH_SHARE_LINE, date, scores.join(' · '), `${finalTotal.toLocaleString()} / 5,000`].join('\n');
}

// Splits a live score into the location/shape/size point budget the worker's
// daily_draw_sessions storage requires (each 0-1000, summing to total). The
// live reveal shows totalDrawScore's single weighted total; this recomputes
// the same 0.40/0.35/0.25 weights as three parts that add up exactly, which
// can differ from the live total by a point or two of independent rounding.
export function drawRoundPoints(score) {
  const location = Math.round(1000 * 0.40 * score.proximity);
  const shape = Math.round(1000 * 0.35 * score.shape);
  const size = Math.round(1000 * 0.25 * score.size);
  return { location, shape, size, total: location + shape + size };
}

export function sketchState(session) {
  const rounds = Array.isArray(session?.rounds) ? session.rounds : [];
  const completed = Boolean(session?.completedAt || session?.completed_at || session?.completed);
  const total = Number(session?.total ?? session?.totalScore ?? session?.total_score) || 0;
  if (completed) return { kind: 'complete', rounds: 5, total };
  if (rounds.length) return { kind: 'progress', rounds: Math.min(rounds.length, 5), total };
  return { kind: 'new', rounds: 0, total: 0 };
}

// Keep the lane-1 contract isolated here. Session flow and writes land below.
export async function fetchSketchSession(date) {
  const { isSignedIn, readAccountSession } = await import('../account/session.js');
  if (!isSignedIn()) return null;
  const { accountApi } = await import('../account/api.js');
  const session = readAccountSession();
  const response = await accountApi(`/v1/daily/draw/session?${new URLSearchParams({ date })}`, { token: session?.sessionToken });
  return response?.session || response || null;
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
  return token ? api(`/v1/daily/draw/session?date=${encodeURIComponent(date)}`, { token }) : null;
}

export async function saveDailyDrawSession(session) {
  const [{ accountApi: api }, { readAccountSession: readSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readSession()?.sessionToken;
  if (!token) return null;
  return api('/v1/daily/draw/session', { method: 'POST', token, body: session });
}

export async function fetchDailyDrawFriends(date) {
  const [{ accountApi: api }, { readAccountSession: readSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readSession()?.sessionToken;
  if (!token) return [];
  const response = await api(`/v1/daily/draw/friends?${new URLSearchParams({ date })}`, { token });
  return response?.friends || [];
}

// Called by the Daily hub after its Draw pool has loaded. Existing target ids
// always win, so a pool deploy cannot change an already-started local day.
export async function openDailySketch({ date, targets }) {
  let stored = await getDailyDrawSession(date);
  const ids = stored?.targetIds || stored?.targets || dailyDrawIds(date, targets);
  const byId = new Map(targets.map((target) => [target.id, target]));
  const selected = ids.map((id) => byId.get(id)).filter(Boolean);
  if (selected.length !== DAILY_DRAW_ROUNDS) throw new Error('Sketch targets are unavailable');
  let session = stored || {
    date,
    seedVersion: DAILY_DRAW_SESSION_VERSION,
    targetIds: ids,
    rounds: [],
    startedAt: new Date().toISOString(),
  };
  if (!stored) session = (await saveDailyDrawSession(session)) || session;
  let friendsPromise = null;
  const loadFriends = () => friendsPromise ||= fetchDailyDrawFriends(date);
  const { startDailyDrawSession } = await import('./draw-mode.js');
  return startDailyDrawSession(selected, {
    results: (session.rounds || []).map((round, index) => ({ target: selected[index], score: round.score || round })),
    onRound: async ({ target, score, drawing, round }) => {
      const slot = round - 1;
      const record = { slot, points: normalizeDrawing(drawing), ...drawRoundPoints(score) };
      session = { ...session, rounds: [...(session.rounds || []).filter((item) => item.slot !== slot), record] };
      session = (await saveDailyDrawSession(session)) || session;
    },
    onResults: async (results) => {
      const total = results.reduce((sum, result) => sum + result.score.total, 0);
      session = { ...session, complete: true, completedAt: new Date().toISOString(), total };
      await saveDailyDrawSession(session);
    },
    onQuit: async () => { await saveDailyDrawSession(session); },
    shareText: (results) => sketchShareText({ date, rounds: results, total: results.reduce((sum, result) => sum + result.score.total, 0) }),
    date,
    friendRoundSummaries: async () => loadFriends(),
    friendDaySummaries: async () => loadFriends(),
    loadFriendSession: async (friend) => ({
      total: friend.total,
      rounds: [...(friend.rounds || [])].sort((a, b) => a.slot - b.slot),
    }),
    onInvite: () => import('../account/sheet.js').then(({ openAccountSheet }) => openAccountSheet()).catch(() => {}),
  });
}
