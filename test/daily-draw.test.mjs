import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  sketchShareText,
  sketchState, fetchSketchSession, openDailySketch, fetchCanonicalDrawIds, drawRoundPoints, dailyDrawNeedsSync,
  syncDailySketchOnOpen, resetDailySketchIfRequested, saveLocalSession, readLocalDailyDrawSession,
  normalizeDrawing,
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

test('Sketch share text follows the Pin headline, date, separator, and 1K convention', () => {
  assert.equal(sketchShareText({ date: '2026-12-06', rounds: [100, 200, 300, 400, 500] }),
    'I scored 1,500 on\nwww.where-on.earth/sketch ✍️\n\nSunday 6 December\n100 | 200 | 300 | 400 | 500');
  assert.match(sketchShareText({ date: '2026-12-06', rounds: [1000] }), /1K$/);
});

test('Sketch storage keeps every point of an over-limit stroke', () => {
  const stroke = Array.from({ length: 2000 }, (_, index) => [index, index < 1900 ? 0 : index - 1900]);
  const stored = normalizeDrawing(stroke);
  assert.equal(stored.length, 2000);
  assert.deepEqual(stored[0], [0, 0]);
  assert.deepEqual(stored.at(-1), [1999, 99]);
});

test('Sketch storage leaves an under-limit stroke unchanged', () => {
  const stroke = [[-73.99, 40.75], [-73.98, 40.75], [-73.97, 40.76]];
  assert.deepEqual(normalizeDrawing(stroke), stroke);
});

// The hub's reader (sketchState, fetchSketchSession) shipped on main before
// Sketch had a session flow; this lane's selection and session code
// (fetchCanonicalDrawIds, sketchShareText, openDailySketch) landed separately. Both
// must come from the one merged module without either side disappearing.
test('the hub reader and the Sketch session flow coexist in daily-draw.js', () => {
  assert.equal(typeof sketchState, 'function');
  assert.equal(typeof fetchSketchSession, 'function');
  assert.equal(typeof openDailySketch, 'function');
  assert.equal(typeof fetchCanonicalDrawIds, 'function');
  assert.deepEqual(sketchState({ rounds: [100, 200], total: 300 }), { kind: 'progress', rounds: 2, total: 300 });
  assert.deepEqual(sketchState({ completedAt: '2026-12-06', rounds: [800, 800, 800, 900, 900].map((total, slot) => ({ slot, total })) }), { kind: 'complete', rounds: 5, total: 4200 });
});

// Stored rounds carry the raw component scores (0 to 1000 each, the
// scale the live reveal displays) and the weighted total: Location 50,
// Shape 30, Size 20.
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
    const weighted = Math.round(0.50 * points.location + 0.30 * points.shape + 0.20 * points.size);
    assert.ok(Math.abs(points.total - weighted) <= 1, `total ${points.total} vs weighted ${weighted}`);
    for (const key of ['location', 'shape', 'size', 'total']) {
      assert.ok(Number.isInteger(points[key]) && points[key] >= 0 && points[key] <= 1000, `${key}=${points[key]}`);
    }
  }
  // A full scoreDrawing result stores its displayed components and total.
  const full = drawRoundPoints({ proximity: 0.5, shape: 0.5, size: 0.5, total: 500, displayed: { location: 501, shape: 499, size: 500 } });
  assert.deepEqual(full, { location: 501, shape: 499, size: 500, total: 500 });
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
    value: JSON.stringify({ '2026-12-06': { date: '2026-12-06', targetIds: ['a'], rounds: [0, 1, 2, 3, 4].map((slot) => ({ slot, total: 900 })), completedAt: 'done', total: 4500 } }),
    getItem() { return this.value; }, setItem(_, value) { this.value = value; },
  };
  saveLocalSession({ date: '2026-12-06', targetIds: ['a'], rounds: [] });
  const stored = JSON.parse(globalThis.localStorage.value)['2026-12-06'];
  assert.equal(stored.rounds.length, 5);
  assert.equal(stored.completedAt, 'done');
});

test('the hub can read today\'s local Sketch session without an account request', () => {
  globalThis.localStorage = {
    value: JSON.stringify({ '2026-12-06': { date: '2026-12-06', rounds: [{ slot: 0, total: 700 }], total: 700 } }),
    getItem() { return this.value; }, setItem(_, value) { this.value = value; },
  };
  assert.deepEqual(readLocalDailyDrawSession('2026-12-06'), { date: '2026-12-06', rounds: [{ slot: 0, total: 700 }], total: 700 });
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
  const ids = ['country:3', 'country:9', 'country:27', 'country:81', 'state:US-5']; // the dealt five
  globalThis.fetch = async (url) => (new URL(url).pathname === '/v1/daily/draw/canonical'
    ? new Response(JSON.stringify({ date, targetIds: ids }), { headers: { 'content-type': 'application/json' } })
    : new Response('{}', { status: 404 }));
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
