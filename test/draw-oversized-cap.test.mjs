import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { process as evaluateTarget, OVERSIZED_AREA_CAP } from '../build/make-draw-targets.mjs';

// Simple lon/lat box, large enough that its spherical area is dominated by its
// span rather than by any particular projection quirk near the poles.
function boxRing(spanDeg) {
  const half = spanDeg / 2;
  return [[-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]];
}

test('oversized area cap matches the Russia standard', () => {
  assert.equal(OVERSIZED_AREA_CAP, 17100000);
});

test('a synthetic over-cap target is excluded by the oversized area cap', () => {
  const record = { id: 'test:over-cap', name: 'Synthetic Over Cap', source: 'extent', country: null, rings: [boxRing(40)] };
  const result = evaluateTarget(record);
  assert.ok(result.areaKm2 > OVERSIZED_AREA_CAP);
  assert.equal(result.eligible, false);
  assert.match(result.exclusion, /oversized-target cap/);
});

test('a synthetic under-cap target is not excluded by the oversized area cap', () => {
  const record = { id: 'test:under-cap', name: 'Synthetic Under Cap', source: 'extent', country: null, rings: [boxRing(36)] };
  const result = evaluateTarget(record);
  assert.ok(result.areaKm2 < OVERSIZED_AREA_CAP);
  assert.equal(result.eligible, true);
});

test('the Soviet Union and the Mongol Empire are ineligible in the regenerated pool', () => {
  const pool = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url)));
  const targetIds = new Set(pool.targets.map((target) => target.id));
  for (const id of ['extent:soviet-union', 'extent:mongol-empire']) {
    assert.equal(targetIds.has(id), false, `${id} should not be eligible`);
    const rejected = pool.rejected.find((record) => record.id === id);
    assert.ok(rejected, `${id} should be present in rejected`);
    assert.equal(rejected.areaKm2 > OVERSIZED_AREA_CAP, true);
    assert.match(rejected.exclusion, /oversized-target cap/);
  }
});
