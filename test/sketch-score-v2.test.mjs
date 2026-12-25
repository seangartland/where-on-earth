import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };

const scoring = await import('../src/game/draw-scoring.js');
const { proximityScore, sketchVersionForDate, storedSketchVersion, scoreDrawing, SKETCH_SCORE_VERSION, SKETCH_V2_FIRST_DATE } = scoring;
const { drawRoundPoints, sketchRoundRecord } = await import('../src/modes/daily-draw.js');

const CORNWALL_KM2 = 3534;
const loc = (km, version) => Math.round(1000 * proximityScore(km, CORNWALL_KM2, version));

test('v2 curve reproduces the Cornwall table from the design answer', () => {
  assert.equal(loc(0, 2), 1000);
  assert.equal(loc(60, 2), 961);
  assert.equal(loc(480, 2), 450);
  assert.equal(loc(2531, 2), 250);
  // Other rows of the table (the gaussian then the capped daily term).
  assert.equal(loc(100, 2), 895);
  assert.equal(loc(200, 2), 642);
  assert.equal(loc(250, 2), 500);
  assert.equal(loc(1000, 2), 392);
  assert.equal(loc(3500, 2), 184);
});

test('v1 curve is unchanged', () => {
  assert.equal(loc(0, 1), 1000);
  assert.equal(loc(480, 1), 899); // the answer's table rounds this to 900
  assert.equal(loc(2531, 1), 500);
  assert.equal(loc(200, 1), 961);
});

test('a missing version reads as 1 in the curve too', () => {
  assert.equal(proximityScore(480, CORNWALL_KM2), proximityScore(480, CORNWALL_KM2, 1));
});

test('the daily floor never pays more than half credit under v2', () => {
  for (const km of [0, 10, 100, 250, 1000, 5000, 15000]) {
    for (const area of [700, 3534, 130000, 550000, 17000000]) {
      assert.ok(proximityScore(km, area, 2) <= proximityScore(km, area, 1) + 1e-12);
    }
  }
  // A huge target keeps its target-relative gaussian: unchanged.
  assert.equal(proximityScore(1000, 17000000, 2), proximityScore(1000, 17000000, 1));
});

test('the date gate: 2026-12-25 scores v1, 2026-12-26 scores v2', () => {
  assert.equal(SKETCH_V2_FIRST_DATE, '2026-12-26');
  assert.equal(sketchVersionForDate('2026-12-25'), 1);
  assert.equal(sketchVersionForDate('2026-12-26'), 2);
  assert.equal(sketchVersionForDate('2027-01-01'), 2);
  assert.equal(sketchVersionForDate('2026-01-01'), 1);
  // Practice has no date and scores under the current version.
  assert.equal(sketchVersionForDate(undefined), SKETCH_SCORE_VERSION);
});

function square(lng, lat, half) {
  return [[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half]];
}

test('scoreDrawing applies the gate by the round date through the real scorer', () => {
  const silhouette = square(-4.8, 50.4, 0.3);
  const target = { id: 'test:cornwall', silhouette, areaKm2: CORNWALL_KM2 };
  const draw = square(-1.8, 51.9, 0.3); // a few hundred km away
  const old = scoreDrawing(draw, target, { date: '2026-12-25' });
  const next = scoreDrawing(draw, target, { date: '2026-12-26' });
  assert.equal(old.scoreVersion, 1);
  assert.equal(next.scoreVersion, 2);
  assert.equal(old.raw.distanceKm, next.raw.distanceKm);
  assert.equal(old.size, next.size);
  assert.equal(old.shape, next.shape);
  assert.ok(next.displayed.location < old.displayed.location);
  assert.ok(next.total < old.total);
  assert.equal(old.displayed.location, Math.round(1000 * proximityScore(old.raw.distanceKm, CORNWALL_KM2, 1)));
  assert.equal(next.displayed.location, Math.round(1000 * proximityScore(next.raw.distanceKm, CORNWALL_KM2, 2)));
});

test('version stamp round trip: stored rounds carry it, a missing value reads as 1', () => {
  const stamped = sketchRoundRecord(0, [[1, 2]], { displayed: { location: 900, shape: 600, size: 500 }, total: 730, scoreVersion: 2 });
  assert.equal(stamped.scoreVersion, 2);
  assert.deepEqual({ ...stamped, scoreVersion: undefined }, { slot: 0, points: [[1, 2]], location: 900, shape: 600, size: 500, total: 730, scoreVersion: undefined });
  const oldRound = sketchRoundRecord(0, [], { displayed: { location: 900, shape: 600, size: 500 }, total: 730, scoreVersion: 1 });
  assert.equal(oldRound.scoreVersion, 1);
  // drawRoundPoints itself keeps its pinned four-field shape.
  assert.deepEqual(Object.keys(drawRoundPoints({ displayed: { location: 900, shape: 600, size: 500 }, total: 730 })), ['location', 'shape', 'size', 'total']);
  // JSON round trip (localStorage / worker body) keeps it.
  assert.equal(storedSketchVersion(JSON.parse(JSON.stringify(stamped))), 2);
  assert.equal(storedSketchVersion({ location: 1, shape: 1, size: 1, total: 1 }), 1);
  assert.equal(storedSketchVersion(null), 1);
  assert.equal(storedSketchVersion({ scoreVersion: 'x' }), 1);
});

test('the Daily scorer is always handed the round date', () => {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(source, /scoreDrawing\(stroke\.vectors, target, \{ date: dailySession\?\.date \}\)/);
});

test('a device copy of an older version never replaces a newer stored round in a merge', async () => {
  const source = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  assert.match(source, /storedSketchVersion\(held\) > storedSketchVersion\(round\)/);
});
