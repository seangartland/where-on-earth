import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  dailyDrawIds, dailyDrawTargets, DRAW_SEED_VERSION, sketchShareText,
  sketchState, fetchSketchSession, openDailySketch, drawRoundPoints, dailyDrawNeedsSync,
  syncDailySketchOnOpen, resetDailySketchIfRequested, saveLocalSession, readLocalDailyDrawSession,
  DAILY_DRAW_POINT_LIMIT, normalizeDrawing,
} from '../src/modes/daily-draw.js';

// core/config.js reads the page URL at import time; openDailySketch reaches
// it through a dynamic import once a session read needs account/api.js.
globalThis.location ??= new URL('https://where-on.earth/');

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

test('Sketch storage samples an over-limit stroke from its start through its tail', () => {
  const stroke = Array.from({ length: 2000 }, (_, index) => [index, index < 1900 ? 0 : index - 1900]);
  const stored = normalizeDrawing(stroke);
  assert.equal(stored.length, DAILY_DRAW_POINT_LIMIT);
  assert.deepEqual(stored[0], [0, 0]);
  assert.deepEqual(stored.at(-1), [1999, 99]);
  assert.ok(stored.some(([lon]) => lon >= 1900), 'the distinct tail is retained');
  assert.ok(stored.some(([lon]) => lon > 800), 'points span beyond the old prefix cap');
});

test('Sketch storage leaves an under-limit stroke unchanged', () => {
  const stroke = [[-73.99, 40.75], [-73.98, 40.75], [-73.97, 40.76]];
  assert.deepEqual(normalizeDrawing(stroke), stroke);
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

// Stored rounds carry the raw component scores (0 to 1000 each, the
// scale the live reveal displays) and the weighted total: Location 40,
// Shape 35, Size 25.
test('drawRoundPoints stores raw component scores and the weighted total', () => {
  for (const score of [
    { proximity: 1, shape: 1, size: 1 },
    { proximity: 0, shape: 0, size: 0 },
    { proximity: 0.731, shape: 0.284, size: 0.957 },
    { proximity: 0.001, shape: 0.999, size: 0.5 },
  ]) {
    const points = drawRoundPoints(score);
    assert.equal(points.location, Math.round(1000 * score.proximity));
    assert.equal(points.shape, Math.round(1000 * score.shape));
    assert.equal(points.size, Math.round(1000 * score.size));
    const weighted = Math.round(0.40 * points.location + 0.35 * points.shape + 0.25 * points.size);
    assert.ok(Math.abs(points.total - weighted) <= 1, `total ${points.total} vs weighted ${weighted}`);
    for (const key of ['location', 'shape', 'size', 'total']) {
      assert.ok(Number.isInteger(points[key]) && points[key] >= 0 && points[key] <= 1000, `${key}=${points[key]}`);
    }
  }
  // A full scoreDrawing result stores its displayed components and total.
  const full = drawRoundPoints({ proximity: 0.5, shape: 0.5, size: 0.5, total: 500, displayed: { location: 501, shape: 499, size: 500 } });
  assert.deepEqual(full, { location: 501, shape: 499, size: 500, total: 500 });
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

// Regression for the Review bounce (BRIEF-SKETCH-REVIEW.md): Sean's
// production server row stores each round as exactly {slot, points,
// location, shape, size, total}, with completedAt a raw epoch-ms integer
// (never an ISO string), and no nested score object. openDailySketch must
// resolve the full session through to the draw-mode hand-off without
// throwing on that shape. draw-mode.js itself cannot load under node (it
// imports three, resolvable only via the browser import map), so the one
// acceptable rejection here is that hand-off, exactly like
// daily-draw-save-e2e.test.mjs's openUntilDrawMode; any other error means
// the production row shape broke openDailySketch again.
test('a completed Sketch day in the production row shape reaches the draw-mode hand-off without throwing', async () => {
  const date = '2026-12-06';
  const ids = dailyDrawIds(date, pool, DRAW_SEED_VERSION);
  const points = [[2.12, 48.85], [2.5, 48.9], [2.2, 49.1], [2.12, 48.85]];
  const session = {
    date, seedVersion: 1, targetIds: ids,
    rounds: ids.map((_, slot) => ({ slot, points, location: 300, shape: 300, size: 200, total: 800 })),
    startedAt: Date.now() - 600000,
    completedAt: Date.now(),
    total: 4000,
  };
  globalThis.localStorage = {
    value: JSON.stringify({ [date]: session }),
    getItem() { return this.value; }, setItem(_, value) { this.value = value; },
  };
  try {
    await openDailySketch({ date, targets: pool });
  } catch (error) {
    assert.match(error.message, /Cannot find package 'three'/, `unexpected throw before the draw-mode hand-off: ${error.message}`);
  }
});

test('reviewing an already-complete Sketch day is guarded against refiring completion', () => {
  const source = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  assert.match(source, /const alreadyComplete = Boolean\(stored\?\.completedAt \|\| stored\?\.completed_at \|\| stored\?\.complete\);/);
  assert.match(source, /onResults: async \(results\) => \{\s*\n\s*if \(alreadyComplete\) return;/);
});
