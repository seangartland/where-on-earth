import assert from 'node:assert/strict';
import test from 'node:test';
import { polygonArea } from '../src/game/draw-geometry.js';
import { drawScoreBand, scoreDrawing, shapeScore, totalDrawScore } from '../src/game/draw-scoring.js';

const square = (lng, lat, size) => [[lng - size, lat - size], [lng + size, lat - size], [lng + size, lat + size], [lng - size, lat + size]];
const boot = [[9, 46], [13, 45], [13, 42], [16, 40], [18, 40], [16, 38], [15, 37], [13, 38], [12, 41], [10, 43]];

test('spherical area matches known one degree equatorial and hemisphere fixtures', () => {
  assert.ok(Math.abs(polygonArea(square(0, 0, 0.5)) - 12364) < 20);
  const hemisphere = [[-180, 0], [-90, 0], [0, 0], [90, 0], [180, 0], [180, 90], [-180, 90]];
  const expected = 2 * Math.PI * 6371.0088 ** 2;
  assert.ok(Math.abs(polygonArea(hemisphere) - expected) / expected < 0.01);
});

test('shape alignment ignores translation, uniform size, and twist without reflection', () => {
  const moved = boot.map(([x, y]) => [x * 0.5 - 80, (y - 42) * 0.5 + 35]);
  const result = shapeScore(moved, boot, { resolution: 128 });
  assert.ok(result.score > 0.78);
  assert.ok(shapeScore([...boot].reverse(), boot, { resolution: 128 }).score > 0.95);
});

test('Italy worked component examples reproduce their published totals within a few points', () => {
  const examples = [[0.92, 0.84, 0.95, 903], [0.50, 0.82, 0.98, 778], [1, 0.90, 0.02, 202]];
  for (const [size, shape, proximity, expected] of examples) assert.ok(Math.abs(totalDrawScore(size, shape, proximity) - expected) <= 3);
  const target = { silhouette: boot, areaKm2: polygonArea(boot) };
  const placed = scoreDrawing(boot, target, { resolution: 128 });
  const far = scoreDrawing(boot.map(([x, y]) => [x - 80, y - 2]), target, { resolution: 128 });
  assert.ok(placed.total > far.total);
  assert.ok(placed.shape > 0.95 && far.shape > 0.75);
});

test('draw totals and displayed components use the 1,000-point scale', () => {
  const target = { silhouette: boot, areaKm2: polygonArea(boot) };
  const score = scoreDrawing(boot, target, { resolution: 128 });
  assert.equal(score.total, 1000);
  assert.deepEqual(score.displayed, { size: 1000, shape: 1000, location: 1000 });
});

test('draw score bands use mode-specific language', () => {
  assert.equal(drawScoreBand(900), 'Masterful');
  assert.equal(drawScoreBand(750), 'Strong');
  assert.equal(drawScoreBand(500), 'Recognizable');
  assert.equal(drawScoreBand(499), 'Keep sketching');
});
