import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { lonLatToGlobeVector, polygonArea } from '../src/game/draw-geometry.js';
import { displayRoundComponents, drawScoreBand, proximityScore, scoreDrawing, shapeScore, totalDrawScore } from '../src/game/draw-scoring.js';

const drawTargets = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url)));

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

test('v2 applies its stretch-frame gesture blend to the elongated Andes target', () => {
  const andes = drawTargets.targets.find((target) => target.id === 'extent:andes');
  assert.ok(andes, 'missing Andes from draw pool');
  const result = shapeScore(andes.silhouette.map(([lng, lat]) => [lng * 0.97, lat]), andes.silhouette, { resolution: 96 });
  assert.equal(result.shapeMetric, 2);
  assert.ok(result.elongation > 6);
  assert.equal(result.gestureWeight, 0.60);
  assert.ok(result.stretchIouAtTwist >= result.iouAtTwist);
});

test('draw total is the weighted arithmetic sum', () => {
  const examples = [[0.92, 0.84, 0.95, 911], [0.50, 0.82, 0.98, 836], [1, 0.90, 0.02, 480], [0.247, 0.817, 0, 295]];
  for (const [size, shape, proximity, expected] of examples) assert.equal(totalDrawScore(size, shape, proximity), expected);
  const target = { silhouette: boot, areaKm2: polygonArea(boot) };
  const placed = scoreDrawing(boot, target, { resolution: 128 });
  const far = scoreDrawing(boot.map(([x, y]) => [x - 80, y - 2]), target, { resolution: 128 });
  assert.ok(placed.total > far.total);
  assert.ok(placed.shape > 0.95 && far.shape > 0.75);
});

test('location pays the kinder Gaussian or Daily distance curve', () => {
  const points = (distance, area) => Math.round(proximityScore(distance, area) * 1000);
  assert.ok(points(3254, 267667) >= 350 && points(3254, 267667) <= 450, `Gabon: ${points(3254, 267667)}`);
  assert.ok(points(663, 145746) >= 800 && points(663, 145746) <= 900, `Iowa: ${points(663, 145746)}`);
  assert.ok(points(100, 648041) >= 950, `Chile: ${points(100, 648041)}`);
  assert.ok(points(663, 1849000) >= 850, `Sudan: ${points(663, 1849000)}`);
  assert.ok(points(8, 11800) >= 990, `Lake Malawi: ${points(8, 11800)}`);
  assert.ok(points(10000, 145746) >= 20 && points(10000, 145746) <= 60, `10,000 km: ${points(10000, 145746)}`);
  assert.ok(points(5000, 145746) >= 180 && points(5000, 145746) <= 270, `5,000 km: ${points(5000, 145746)}`);
});

test('zero-valued components contribute their weighted zero without special casing', () => {
  assert.equal(totalDrawScore(1, 0, 1), 700);
  assert.equal(totalDrawScore(1, 1, 0), 500);
  assert.equal(totalDrawScore(0, 1, 1), 800);
});

test('a target silhouette drawn on the globe keeps an accurate location across hemispheres', () => {
  for (const name of ['Estonia', 'Argentina', 'Madagascar', 'Australia']) {
    const target = drawTargets.targets.find((candidate) => candidate.name === name);
    assert.ok(target, `missing ${name} from draw pool`);
    const result = scoreDrawing(target.silhouette.map(lonLatToGlobeVector), target, { resolution: 16 });
    assert.ok(result.raw.distanceKm < 1, `${name}: ${result.raw.distanceKm} km`);
    assert.ok(result.displayed.location >= 99, `${name}: ${result.displayed.location}`);
  }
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

test('displayRoundComponents unscales legacy share-shaped rounds and passes raw rounds through', () => {
  // Sean's 2026-12-08 Kola Peninsula round as stored: shares of 400/350/250.
  assert.deepEqual(displayRoundComponents({ location: 27, shape: 144, size: 169, total: 340 }),
    { location: 68, shape: 411, size: 676, total: 340 });
  // A raw round (total is the weighted mean) is untouched.
  assert.deepEqual(displayRoundComponents({ location: 68, shape: 411, size: 676, total: 340 }),
    { location: 68, shape: 411, size: 676, total: 340 });
  // A perfect raw round and an empty round are both stable.
  assert.deepEqual(displayRoundComponents({ location: 1000, shape: 1000, size: 1000, total: 1000 }),
    { location: 1000, shape: 1000, size: 1000, total: 1000 });
  assert.deepEqual(displayRoundComponents({ location: 0, shape: 0, size: 0, total: 0 }),
    { location: 0, shape: 0, size: 0, total: 0 });
  assert.deepEqual(displayRoundComponents(null), { location: 0, shape: 0, size: 0, total: 0 });
});
