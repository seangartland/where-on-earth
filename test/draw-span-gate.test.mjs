import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { process as evaluateTarget } from '../build/make-draw-targets.mjs';

// Sean's 2026-12-08 ruling: the pool's upper bound is the one-view span
// lens (bounding cap), not an area cap. Russia measures 38.9 degrees of
// cap radius and is a normal target now; the old 17,100,000 km2 Russia
// standard and the Russia/Antarctica editorial exclusion are retired.

// Simple lon/lat box: its bounding cap grows with its span.
function boxRing(spanDeg) {
  const half = spanDeg / 2;
  return [[-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]];
}

test('a very wide target is excluded by the bounding cap gate', () => {
  const record = { id: 'test:over-cap', name: 'Synthetic Over Cap', source: 'extent', country: null, rings: [boxRing(170)] };
  const result = evaluateTarget(record);
  assert.equal(result.eligible, false);
  assert.match(result.exclusion, /bounding cap exceeds/);
});

test('a wide but viewable target is eligible despite a huge area', () => {
  const record = { id: 'test:under-cap', name: 'Synthetic Under Cap', source: 'extent', country: null, rings: [boxRing(40)] };
  const result = evaluateTarget(record);
  assert.ok(result.areaKm2 > 1000000);
  assert.equal(result.eligible, true);
});

test('Russia is in the pool', () => {
  const pool = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url)));
  const russia = pool.targets.find((target) => target.id === 'country:Russia');
  assert.ok(russia, 'country:Russia should be a target');
  assert.ok(russia.boundingCap.radiusDeg < 80);
});

test('the Soviet Union and the Mongol Empire are absent after quarantine', () => {
  const pool = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url)));
  const targetIds = new Set(pool.targets.map((target) => target.id));
  const rejectedIds = new Set(pool.rejected.map((record) => record.id));
  for (const id of ['extent:soviet-union', 'extent:mongol-empire']) {
    assert.equal(targetIds.has(id), false, `${id} should not be a target`);
    assert.equal(rejectedIds.has(id), false, `${id} should not be rejected`);
  }
});
