import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dailyDrawIds, dailyDrawTargets, DRAW_SEED_VERSION, sketchShareText,
  sketchState, fetchSketchSession, openDailySketch, drawRoundPoints, dailyDrawNeedsSync,
  syncDailySketchOnOpen, resetDailySketchIfRequested, saveLocalSession, readLocalDailyDrawSession,
} from '../src/modes/daily-draw.js';

const dateAt = (offset) => new Date(Date.UTC(2026, 9, 1 + offset)).toISOString().slice(0, 10);
const pool = Array.from({ length: 220 }, (_, index) => ({
  id: `country:${index}`,
  source: 'country',
  eligible: true,
})).concat(Array.from({ length: 60 }, (_, index) => ({
  id: `state:US-${index}`,
  source: 'state',
  eligible: true,
})));

test('Sketch seeding is deterministic for its date and seed version', () => {
  assert.deepEqual(dailyDrawIds('2027-04-19', pool, DRAW_SEED_VERSION), dailyDrawIds('2027-04-19', pool, DRAW_SEED_VERSION));
});

test('Sketch targets do not repeat in a trailing 29-day window', () => {
  const history = [];
  for (let day = 0; day < 365; day++) {
    const ids = dailyDrawIds(dateAt(day), pool);
    const prior = new Set(history.flat());
    ids.forEach((id) => assert.equal(prior.has(id), false, `${id} repeated on ${dateAt(day)}`));
    history.push(ids);
    if (history.length > 29) history.shift();
  }
});

test('Sketch has at most one US state in each session', () => {
  for (let day = 0; day < 365; day++) {
    assert.ok(dailyDrawTargets(dateAt(day), pool).filter((target) => target.source === 'state').length <= 1);
  }
});

test('Sketch share text follows the Pin headline, date, separator, and 1K convention', () => {
  assert.equal(sketchShareText({ date: '2026-12-06', rounds: [100, 200, 300, 400, 500] }),
    'I scored 1,500 on\nwww.where-on.earth/sketch ✍️\n\nSunday, December 6\n100 | 200 | 300 | 400 | 500');
  assert.match(sketchShareText({ date: '2026-12-06', rounds: [1000] }), /1K$/);
});

test('Sketch seeding excludes targets actually served in the preceding 29 days', () => {
  const served = dailyDrawIds('2026-12-05', pool);
  const picks = dailyDrawIds('2026-12-06', pool, DRAW_SEED_VERSION, served);
  for (const id of served) assert.equal(picks.includes(id), false);
});

// The hub's reader (sketchState, fetchSketchSession) shipped on main before
// Sketch had a session flow; this lane's selection and session code
// (dailyDrawIds, sketchShareText, openDailySketch) landed separately. Both
// must come from the one merged module without either side disappearing.
test('the hub reader and the Sketch session flow coexist in daily-draw.js', () => {
  assert.equal(typeof sketchState, 'function');
  assert.equal(typeof fetchSketchSession, 'function');
  assert.equal(typeof openDailySketch, 'function');
  assert.equal(typeof dailyDrawIds, 'function');
  assert.deepEqual(sketchState({ rounds: [1, 2], total: 300 }), { kind: 'progress', rounds: 2, total: 300 });
  assert.deepEqual(sketchState({ completedAt: '2026-12-06', total: 4200 }), { kind: 'complete', rounds: 5, total: 4200 });
});

// Each round's location/shape/size must sum exactly to total: the
// daily_draw_sessions worker schema rejects a session otherwise.
test('drawRoundPoints splits a score into a location/shape/size budget that sums to its total', () => {
  for (const score of [
    { proximity: 1, shape: 1, size: 1 },
    { proximity: 0, shape: 0, size: 0 },
    { proximity: 0.731, shape: 0.284, size: 0.957 },
    { proximity: 0.001, shape: 0.999, size: 0.5 },
  ]) {
    const points = drawRoundPoints(score);
    assert.equal(points.location + points.shape + points.size, points.total);
    for (const key of ['location', 'shape', 'size', 'total']) {
      assert.ok(Number.isInteger(points[key]) && points[key] >= 0 && points[key] <= 1000, `${key}=${points[key]}`);
    }
  }
});

test('a stored session heals when a target leaves the pool, keeping its other slots', async () => {
  const { healSessionTargetIds } = await import('../src/modes/daily-draw.js');
  const date = '2026-12-06';
  const stored = [...dailyDrawIds(date, pool, DRAW_SEED_VERSION)];
  const shrunk = pool.filter((target) => target.id !== stored[2]);
  const healed = healSessionTargetIds(stored, shrunk, date);
  assert.ok(healed);
  assert.equal(healed.ids.length, 5);
  assert.deepEqual(healed.replacedSlots, [2]);
  assert.equal(healed.ids[0], stored[0]);
  assert.equal(healed.ids[1], stored[1]);
  assert.equal(healed.ids[3], stored[3]);
  assert.equal(healed.ids[4], stored[4]);
  assert.ok(shrunk.some((target) => target.id === healed.ids[2]));
  assert.equal(new Set(healed.ids).size, 5);
  assert.equal(healSessionTargetIds(stored, pool, date), null);
});

test('opening Sketch re-syncs a local session ahead of the server exactly once', async () => {
  const local = { date: '2026-12-06', rounds: [{ slot: 0, points: [], location: 400, shape: 300, size: 200, total: 900 }] };
  const remote = { date: local.date, rounds: [] };
  assert.equal(dailyDrawNeedsSync(local, remote), true);
  let saves = 0;
  const synced = await syncDailySketchOnOpen({ ...local, syncPending: true }, dailyDrawNeedsSync(local, remote), async (session) => {
    saves += 1;
    return { ...session, syncPending: undefined };
  });
  assert.equal(saves, 1);
  assert.equal(synced.rounds.length, 1);
});

test('opening Sketch does not post an in-sync session', async () => {
  const session = { date: '2026-12-06', rounds: [{ slot: 0, points: [], location: 400, shape: 300, size: 200, total: 900 }] };
  assert.equal(dailyDrawNeedsSync(session, session), false);
  let saves = 0;
  await syncDailySketchOnOpen(session, dailyDrawNeedsSync(session, session), async () => { saves += 1; });
  assert.equal(saves, 0);
});

test('Sketch device-only state appears while pending and clears after sync', () => {
  assert.deepEqual(sketchState({ rounds: [], syncPending: true }), { kind: 'new', rounds: 0, total: 0, deviceOnly: true });
  assert.deepEqual(sketchState({ rounds: [] }), { kind: 'new', rounds: 0, total: 0 });
});

test('saving a stale session keeps the fuller local session for the date', () => {
  globalThis.localStorage = {
    value: JSON.stringify({ '2026-12-06': { date: '2026-12-06', targetIds: ['a'], rounds: [{ slot: 0, total: 900 }], completedAt: 'done', total: 900 } }),
    getItem() { return this.value; }, setItem(_, value) { this.value = value; },
  };
  saveLocalSession({ date: '2026-12-06', targetIds: ['a'], rounds: [] });
  const stored = JSON.parse(globalThis.localStorage.value)['2026-12-06'];
  assert.equal(stored.rounds.length, 1);
  assert.equal(stored.completedAt, 'done');
});

test('the hub can read today\'s local Sketch session without an account request', () => {
  globalThis.localStorage = {
    value: JSON.stringify({ '2026-12-06': { date: '2026-12-06', rounds: [{ slot: 0 }], total: 700 } }),
    getItem() { return this.value; }, setItem(_, value) { this.value = value; },
  };
  assert.deepEqual(readLocalDailyDrawSession('2026-12-06'), { date: '2026-12-06', rounds: [{ slot: 0 }], total: 700 });
});

test('reset-today removes only today\'s stored Sketch session', () => {
  globalThis.localStorage = {
    value: JSON.stringify({ '2026-12-06': { date: '2026-12-06' }, '2026-12-05': { date: '2026-12-05' } }),
    getItem() { return this.value; }, setItem(_, value) { this.value = value; },
  };
  assert.equal(resetDailySketchIfRequested('2026-12-06', '?reset-today=1'), true);
  assert.deepEqual(JSON.parse(globalThis.localStorage.value), { '2026-12-05': { date: '2026-12-05' } });
  assert.equal(resetDailySketchIfRequested('2026-12-05', ''), false);
});
