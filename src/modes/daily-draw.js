// Daily Sketch selection and session persistence. This module intentionally
// has no DOM dependency: selection must be identical on every device.
import { dayNumber, hashSeed, randomFrom } from '../daily.js';
import { SKETCH_SHARE_LINE } from '../core/format.js';

export const DRAW_SEED_VERSION = 'draw-v1';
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

export async function getDailyDrawSession(date) {
  const [{ accountApi }, { readAccountSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readAccountSession()?.sessionToken;
  return token ? accountApi(`/v1/daily/draw/session?date=${encodeURIComponent(date)}`, { token }) : null;
}

export async function saveDailyDrawSession(session) {
  const [{ accountApi }, { readAccountSession }] = await Promise.all([import('../account/api.js'), import('../account/session.js')]);
  const token = readAccountSession()?.sessionToken;
  if (!token) return null;
  const rounds = (session.rounds || []).map((round) => ({ ...round, drawing: normalizeDrawing(round.drawing) }));
  return accountApi('/v1/daily/draw/session', { method: 'POST', token, body: { ...session, rounds } });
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
    seedVersion: DRAW_SEED_VERSION,
    targetIds: ids,
    rounds: [],
    startedAt: new Date().toISOString(),
  };
  if (!stored) session = (await saveDailyDrawSession(session)) || session;
  const { startDailyDrawSession } = await import('./draw-mode.js');
  return startDailyDrawSession(selected, {
    results: (session.rounds || []).map((round, index) => ({ target: selected[index], score: round.score || round })),
    onRound: async ({ target, score, drawing, round }) => {
      const record = { targetId: target.id, drawing: normalizeDrawing(drawing), score, total: score.total };
      session = { ...session, rounds: [...(session.rounds || []).slice(0, round - 1), record] };
      session = (await saveDailyDrawSession(session)) || session;
    },
    onResults: async (results) => {
      const total = results.reduce((sum, result) => sum + result.score.total, 0);
      session = { ...session, complete: true, completedAt: new Date().toISOString(), total };
      await saveDailyDrawSession(session);
    },
    onQuit: async () => { await saveDailyDrawSession(session); },
    shareText: (results) => sketchShareText({ date, rounds: results, total: results.reduce((sum, result) => sum + result.score.total, 0) }),
  });
}
