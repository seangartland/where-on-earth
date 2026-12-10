// Rotation subset of DESIGN-DRAW-V2.md's Lane B test anchors (BRIEF-ROTATION-FLOOR.md
// Part 1): B1, B2, B3, B6, plus the two calibration anchors the brief names.
// B4 (real anchor drawings) and B5 (multi-ring) are out of scope: B4 needs
// production database access Sean has not granted (see REPORT-ROTATION-FLOOR.md),
// and B5 belongs to the ring-set lane this build does not pull forward.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { areaCentroid, lonLatToVector, vectorToLonLat } from '../src/game/draw-geometry.js';
import { rotationWeight, scoreDrawing, shapeScore } from '../src/game/draw-scoring.js';

const drawTargets = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url)));
const findTarget = (name) => {
  const target = drawTargets.targets.find((candidate) => candidate.name === name);
  assert.ok(target, `missing ${name} from draw pool`);
  return target;
};

function rotateAboutAxis(v, axis, angleRad) {
  const cos = Math.cos(angleRad); const sin = Math.sin(angleRad);
  const dot = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2];
  const cross = [axis[1] * v[2] - axis[2] * v[1], axis[2] * v[0] - axis[0] * v[2], axis[0] * v[1] - axis[1] * v[0]];
  return [
    v[0] * cos + cross[0] * sin + axis[0] * dot * (1 - cos),
    v[1] * cos + cross[1] * sin + axis[1] * dot * (1 - cos),
    v[2] * cos + cross[2] * sin + axis[2] * dot * (1 - cos),
  ];
}

// A "perfect tracing rotated on the sphere about its own centroid" (design
// section 1.3's table): spin the ring about the axis through its own area
// centroid, which is exactly the twist shapeScore searches over.
function spinAboutOwnCentroid(ring, degrees) {
  const axis = areaCentroid(ring);
  const angle = degrees * Math.PI / 180;
  return ring.map((point) => vectorToLonLat(rotateAboutAxis(lonLatToVector(point), axis, angle)));
}

test('B1: rotationWeight is 1 within 15 degrees, a linear ramp to 0 at 90, 0 beyond', () => {
  const cases = [[0, 1], [15, 1], [20, 0.933], [30, 0.8], [45, 0.6], [60, 0.4], [90, 0], [180, 0]];
  for (const [delta, expected] of cases) {
    assert.equal(Number(rotationWeight(delta).toFixed(3)), expected, `delta=${delta}`);
    assert.equal(Number(rotationWeight(-delta).toFixed(3)), expected, `delta=-${delta}`);
  }
});

test('B2: perfect tracings of Chile, Portugal, Crete, Lake Malawi rotated on the sphere score the design table (+/- 2)', () => {
  const expected = {
    Chile: { 15: 1000, 20: 933, 30: 800, 45: 600, 90: 49, 180: 594 },
    Portugal: { 15: 1000, 20: 933, 30: 800, 45: 600, 90: 228, 180: 717 },
    Crete: { 15: 1000, 20: 933, 30: 800, 45: 600, 90: 165, 180: 644 },
    'Lake Malawi': { 15: 1000, 20: 933, 30: 800, 45: 600, 90: 129, 180: 831 },
  };
  for (const [name, byDegree] of Object.entries(expected)) {
    const target = findTarget(name);
    for (const [degrees, want] of Object.entries(byDegree)) {
      const rotated = spinAboutOwnCentroid(target.silhouette, Number(degrees));
      const result = scoreDrawing(rotated, target, { resolution: 96 });
      assert.ok(Math.abs(result.displayed.shape - want) <= 2,
        `${name} at ${degrees} degrees: got ${result.displayed.shape}, want ${want}`);
    }
  }
});

// The exact legacy (pre-rotation-floor) search: an unweighted coarse 10 then
// fine 1 degree refinement, reproduced here (not imported) so the parity
// check compares against what shipped, independent of the new algorithm.
function legacyShapeScore(draw, target, options = {}) {
  const resolution = options.resolution || 96;
  const tolerance = options.tolerance || 0.05;
  const toLonLat = (point) => point.length === 3 ? vectorToLonLat(point) : point;
  const project = (ring, center) => {
    const up = Math.abs(center[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const east0 = [up[1] * center[2] - up[2] * center[1], up[2] * center[0] - up[0] * center[2], up[0] * center[1] - up[1] * center[0]];
    const length = Math.hypot(...east0);
    const east = east0.map((v) => v / length);
    const north = [center[1] * east[2] - center[2] * east[1], center[2] * east[0] - center[0] * east[2], center[0] * east[1] - center[1] * east[0]];
    return ring.map((point) => {
      const v = lonLatToVector(toLonLat(point));
      const k = Math.sqrt(2 / Math.max(1e-9, 1 + v[0] * center[0] + v[1] * center[1] + v[2] * center[2])) * 6371.0088;
      return [k * (v[0] * east[0] + v[1] * east[1] + v[2] * east[2]), k * (v[0] * north[0] + v[1] * north[1] + v[2] * north[2])];
    });
  };
  const planarCentroidArea = (points) => {
    let area = 0; let cx = 0; let cy = 0;
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i]; const [x1, y1] = points[(i + 1) % points.length];
      const cross = x0 * y1 - x1 * y0;
      area += cross; cx += (x0 + x1) * cross; cy += (y0 + y1) * cross;
    }
    area /= 2;
    return { area: Math.abs(area), cx: cx / (6 * area), cy: cy / (6 * area) };
  };
  const rasterize = (points, half, output) => {
    output.fill(0);
    const cell = (2 * half) / resolution;
    const rows = Array.from({ length: resolution }, () => []);
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i]; const [x1, y1] = points[(i + 1) % points.length];
      if (y0 === y1) continue;
      const low = Math.min(y0, y1); const high = Math.max(y0, y1);
      let first = Math.ceil((low + half) / cell - 0.5); let last = Math.ceil((high + half) / cell - 0.5) - 1;
      first = Math.max(0, first); last = Math.min(resolution - 1, last);
      for (let row = first; row <= last; row++) {
        const y = -half + (row + 0.5) * cell;
        rows[row].push(x0 + (y - y0) * (x1 - x0) / (y1 - y0));
      }
    }
    for (let row = 0; row < resolution; row++) {
      const xs = rows[row].sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const first = Math.max(0, Math.ceil((xs[i] + half) / cell - 0.5));
        const last = Math.min(resolution - 1, Math.ceil((xs[i + 1] + half) / cell - 0.5) - 1);
        for (let col = first; col <= last; col++) output[row * resolution + col] = 1;
      }
    }
  };
  const dilate = (mask, radiusCells, distance, output) => {
    if (radiusCells <= 0) { output.set(mask); return; }
    const inf = 1e9;
    for (let i = 0; i < mask.length; i++) distance[i] = mask[i] ? 0 : inf;
    for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
      const i = y * resolution + x; let d = distance[i];
      if (x > 0) d = Math.min(d, distance[i - 1] + 3);
      if (y > 0) { d = Math.min(d, distance[i - resolution] + 3); if (x > 0) d = Math.min(d, distance[i - resolution - 1] + 4); if (x < resolution - 1) d = Math.min(d, distance[i - resolution + 1] + 4); }
      distance[i] = d;
    }
    for (let y = resolution - 1; y >= 0; y--) for (let x = resolution - 1; x >= 0; x--) {
      const i = y * resolution + x; let d = distance[i];
      if (x < resolution - 1) d = Math.min(d, distance[i + 1] + 3);
      if (y < resolution - 1) { d = Math.min(d, distance[i + resolution] + 3); if (x < resolution - 1) d = Math.min(d, distance[i + resolution + 1] + 4); if (x > 0) d = Math.min(d, distance[i + resolution - 1] + 4); }
      distance[i] = d;
    }
    const limit = radiusCells * 3;
    for (let i = 0; i < mask.length; i++) output[i] = distance[i] <= limit ? 1 : 0;
  };
  const iouOf = (a, b) => {
    let intersection = 0; let union = 0;
    for (let i = 0; i < a.length; i++) { union += a[i] | b[i]; intersection += a[i] & b[i]; }
    return union ? intersection / union : 0;
  };
  const flatten = (ring) => {
    const points = project(ring, areaCentroid(ring.map(toLonLat)));
    const { area, cx, cy } = planarCentroidArea(points);
    return { points: points.map(([x, y]) => [x - cx, y - cy]), area };
  };
  const targetFlat = flatten(target.map(toLonLat));
  const drawFlat = flatten(draw.map(toLonLat));
  const scale = Math.sqrt(targetFlat.area / drawFlat.area);
  const scaledDraw = drawFlat.points.map(([x, y]) => [x * scale, y * scale]);
  const radius = (points) => points.reduce((m, [x, y]) => Math.max(m, Math.hypot(x, y)), 0);
  const targetRadius = radius(targetFlat.points);
  const toleranceKm = tolerance * targetRadius;
  const half = (Math.max(targetRadius, radius(scaledDraw)) + toleranceKm) * 1.02;
  const cellKm = (2 * half) / resolution;
  const toleranceCells = toleranceKm / cellKm;
  const n = resolution * resolution;
  const raw = new Uint8Array(n); const distance = new Float32Array(n);
  const targetMask = new Uint8Array(n); const drawMask = new Uint8Array(n);
  rasterize(targetFlat.points, half, raw); dilate(raw, toleranceCells, distance, targetMask);
  const evaluate = (degrees) => {
    const angle = degrees * Math.PI / 180; const cos = Math.cos(angle); const sin = Math.sin(angle);
    rasterize(scaledDraw.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]), half, raw);
    dilate(raw, toleranceCells, distance, drawMask);
    return iouOf(drawMask, targetMask);
  };
  let best = { angle: 0, score: -1 };
  for (let angle = 0; angle < 360; angle += 10) { const score = evaluate(angle); if (score > best.score) best = { angle, score }; }
  const coarse = best.angle;
  for (let offset = -9; offset < 10; offset += 1) {
    if (offset === 0) continue;
    const angle = (coarse + offset + 360) % 360; const score = evaluate(angle);
    if (score > best.score) best = { angle, score };
  }
  return best.score;
}

test('B3: single-ring parity — within 15 degrees of its best fit, v2 Shape is never below the legacy scorer', () => {
  const cases = [
    { name: 'Crete', degrees: [0, 5, 10, 14] },
    { name: 'Lake Huron', degrees: [0, 7, 13] },
    { name: 'Lesotho', degrees: [0, 5, 12] },
  ];
  for (const { name, degrees } of cases) {
    const target = findTarget(name);
    for (const degrees_ of degrees) {
      const rotated = spinAboutOwnCentroid(target.silhouette, degrees_);
      const legacy = legacyShapeScore(rotated, target.silhouette, { resolution: 96 });
      const v2 = shapeScore(rotated, target.silhouette, { resolution: 96 });
      assert.ok(v2.score >= legacy - 1e-9, `${name} at ${degrees_} degrees: v2 ${v2.score} < legacy ${legacy}`);
    }
  }
});

test('B6: the Svalbard polar-frame anchor scores Shape at least 970 with twist within +/- 3 degrees', () => {
  const svalbard = findTarget('Svalbard');
  // Rotate 8 degrees south about the east-west axis through 15E (an axis in
  // the equatorial plane), which moves the drawing's centroid to about 70N
  // while the target's stays at about 78.5N (design section 1.2's anchor).
  const lon0 = 15 * Math.PI / 180;
  const axis = [-Math.sin(lon0), 0, Math.cos(lon0)];
  const angle = -8 * Math.PI / 180;
  const rotated = svalbard.silhouette.map((point) => vectorToLonLat(rotateAboutAxis(lonLatToVector(point), axis, angle)));
  const movedCentroidLat = vectorToLonLat(areaCentroid(rotated))[1];
  assert.ok(Math.abs(movedCentroidLat - 70.5) < 1, `expected the moved centroid near 70.5N, got ${movedCentroidLat}`);
  const result = scoreDrawing(rotated, svalbard, { resolution: 96 });
  assert.ok(result.displayed.shape >= 970, `Shape ${result.displayed.shape} below 970`);
  assert.ok(Math.abs(result.raw.twistDeg) <= 3, `twist ${result.raw.twistDeg} outside +/- 3`);
});

test('calibration: a Crete tracing with ordinary hand wobble (no twist beyond the window) is unchanged', () => {
  const crete = findTarget('Crete');
  const centroid = areaCentroid(crete.silhouette);
  const wobbled = crete.silhouette.map((point, i) => {
    const v = lonLatToVector(point);
    const factor = 0.95 * (1 + 0.1 * Math.sin(0.9 * i));
    const blended = [0, 1, 2].map((k) => centroid[k] + (v[k] - centroid[k]) * factor);
    const n = Math.hypot(...blended);
    return vectorToLonLat(blended.map((x) => x / n));
  });
  const result = scoreDrawing(wobbled, crete, { resolution: 96 });
  // Design section 2.2: a north-up tracing's best twist lands within a few
  // degrees of zero, so v2's weight is 1 and Shape does not move.
  assert.ok(Math.abs(result.raw.twistDeg) <= 15, `unexpected twist ${result.raw.twistDeg}`);
  assert.equal(result.raw.rotationWeight, 1);
  assert.ok(result.displayed.shape >= 855 && result.displayed.shape <= 885, `Shape ${result.displayed.shape} far from the ~865 anchor`);
});

test('calibration: Algeria clipped north of 28.75N moves from the legacy ~733 to v2 ~717-719', () => {
  const algeria = findTarget('Algeria');
  const clipAboveLat = (ring, latMin) => {
    const out = [];
    const inside = (p) => p[1] >= latMin;
    for (let i = 0; i < ring.length; i++) {
      const curr = ring[i]; const prev = ring[(i - 1 + ring.length) % ring.length];
      const currIn = inside(curr); const prevIn = inside(prev);
      if (currIn !== prevIn) {
        const t = (latMin - prev[1]) / (curr[1] - prev[1]);
        out.push([prev[0] + t * (curr[0] - prev[0]), latMin]);
      }
      if (currIn) out.push(curr);
    }
    return out;
  };
  const clipped = clipAboveLat(algeria.silhouette, 28.75);
  const result = scoreDrawing(clipped, algeria, { resolution: 128 });
  // Today's full, unweighted search rescues the clipped drawing by rotating
  // it onto a false alignment well outside +/- 15 (around 238, i.e. about
  // -122 signed). v2's weight pulls the winning twist back to the window
  // edge (design section 2.2: "the best weighted match is the as-drawn
  // orientation plus 15 degrees") and Shape drops.
  assert.ok(Math.abs(result.raw.twistDeg - 15) <= 3, `expected the twist to settle near +15, got ${result.raw.twistDeg}`);
  assert.ok(result.displayed.shape >= 660 && result.displayed.shape <= 690, `Shape ${result.displayed.shape} far from the ~675 anchor`);
  assert.ok(result.total >= 705 && result.total <= 725, `total ${result.total} far from the ~717 anchor`);
  assert.equal(result.displayed.size, 415);
  assert.equal(result.displayed.location, 947);
});
