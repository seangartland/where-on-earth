import {
  EARTH_RADIUS_KM, angularDistance, areaCentroid, equivalentRadius, globeVectorToLonLat,
  lonLatToVector, polygonArea, vectorToLonLat,
} from './draw-geometry.js';

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const asLonLat = (point) => point.length === 3 ? vectorToLonLat(point) : point;
const DEFAULTS = { resolution: 96, tolerance: 0.05 };

// Shape metric version (DESIGN-SHAPE-SCORING.md, "Compatibility, rollout,
// and risks"): version 1 is the plain area-normalized IoU, version 2 adds the
// elongation-gated gesture term below. Every new round carries this tag so
// v1 and v2 scores are never silently mixed in a comparison, best, or record.
export const SHAPE_METRIC_VERSION = 2;

// The gesture blend (DESIGN-SHAPE-SCORING.md, "Proposed score"): a weight
// that rises smoothly with the target's elongation, capped at 0.60 (60%
// stretch-frame / 40% ordinary overlap). The anchors are the design's
// "start the transition around aspect ratio 3 and reach the 0.60 cap
// around 6", with a smoothstep between them so the weight and its slope are
// continuous at both ends. The measure fed in is elongationOf below: the
// target's length along its principal axis over its average width.
export const GESTURE_CAP = 0.60;
export const GESTURE_ASPECT_START = 3;
export const GESTURE_ASPECT_FULL = 6;

export function gestureWeight(elongation) {
  const t = clamp01((elongation - GESTURE_ASPECT_START) / (GESTURE_ASPECT_FULL - GESTURE_ASPECT_START));
  return GESTURE_CAP * t * t * (3 - 2 * t);
}

// Orientation is part of a shape's identity (design: DESIGN-DRAW-V2.md
// section 1.3): free within 15 degrees, a linear ramp to zero at 90, and
// zero from there on (the drawing is then scored as drawn, never worse).
export function rotationWeight(delta) {
  const d = Math.abs(delta);
  if (d <= 15) return 1;
  if (d < 90) return 1 - (d - 15) / 75;
  return 0;
}

const normalizeDeg = (theta) => ((theta % 360) + 360) % 360;
const foldDelta = (theta) => { const n = normalizeDeg(theta); return n > 180 ? 360 - n : n; };
const toSignedTwist = (theta) => { const n = normalizeDeg(theta); return n > 180 ? n - 360 : n; };

export function sizeScore(drawArea, targetArea) {
  if (!(drawArea > 0) || !(targetArea > 0)) return 0;
  return Math.min(drawArea, targetArea) / Math.max(drawArea, targetArea);
}

// Sketch score version (ANSWER-OPUS-SKETCH-SCORING.md). Version 1 is the
// original Location curve (750 km scale floor, uncapped daily floor);
// version 2 tightens the scale floor to 250 km and caps the daily floor at
// half credit. A stored round with no version reads as 1. One Daily date is
// always scored under one version: v2 starts at SKETCH_V2_FIRST_DATE, by the
// round's own date key, so friend comparisons on a date never mix versions.
export const SKETCH_SCORE_VERSION = 2;
export const SKETCH_V2_FIRST_DATE = '2026-12-26';

export function storedSketchVersion(round) {
  const version = Number(round?.scoreVersion);
  return Number.isInteger(version) && version >= 1 ? version : 1;
}

// A dated round (a Daily) scores under the version its date belongs to. An
// undated round (practice) has no friends to compare with and scores under
// the current version.
export function sketchVersionForDate(dateKey) {
  if (typeof dateKey !== 'string' || !dateKey) return SKETCH_SCORE_VERSION;
  return dateKey >= SKETCH_V2_FIRST_DATE ? SKETCH_SCORE_VERSION : 1;
}

// A missing version reads as 1, here as everywhere. The one live caller,
// scoreDrawing, always passes the version derived from the round's date.
export function proximityScore(distanceKm, targetArea, version = 1) {
  const v1 = version < 2;
  const scale = Math.max(2 * equivalentRadius(targetArea), v1 ? 750 : 250);
  const gaussian = 2 ** -((distanceKm / scale) ** 2);
  const daily = (v1 ? 1 : 0.5) * Math.exp(-((distanceKm / 3500) ** 1.13));
  return Math.max(gaussian, daily);
}

export function totalDrawScore(size, shape, proximity) {
  return Math.round(1000 * (0.20 * size + 0.30 * shape + 0.50 * proximity));
}

// These weights apply only to share-shaped rounds stored before 2026-12-08.
// They must never follow live scoring weights.
const LEGACY_LOCATION_WEIGHT = 0.40;
const LEGACY_SHAPE_WEIGHT = 0.35;
const LEGACY_SIZE_WEIGHT = 0.25;

// Rounds stored before 2026-12-08 hold each component already scaled to
// its weighted share (Location out of 400, Shape out of 350, Size out of
// 250) with the total as their plain sum. Detect that shape and unscale
// for display, so a stored round reads on the same 0 to 1000 component
// scale as the live reveal. Raw rounds (total is the weighted mean) pass
// through untouched.
export function displayRoundComponents(round) {
  const location = Number(round?.location) || 0;
  const shape = Number(round?.shape) || 0;
  const size = Number(round?.size) || 0;
  const total = Number(round?.total) || 0;
  const weighted = Math.round(LEGACY_LOCATION_WEIGHT * location + LEGACY_SHAPE_WEIGHT * shape + LEGACY_SIZE_WEIGHT * size);
  if (total === location + shape + size && Math.abs(total - weighted) > 2) {
    return {
      location: Math.min(1000, Math.round(location / LEGACY_LOCATION_WEIGHT)),
      shape: Math.min(1000, Math.round(shape / LEGACY_SHAPE_WEIGHT)),
      size: Math.min(1000, Math.round(size / LEGACY_SIZE_WEIGHT)),
      total,
    };
  }
  return { location, shape, size, total };
}

export function drawScoreBand(score) {
  if (score >= 900) return 'Masterful';
  if (score >= 750) return 'Strong';
  if (score >= 500) return 'Recognizable';
  return 'Keep sketching';
}

function basis(center) {
  // Polar fallback (design section 1.2): only switch the up axis within
  // about 0.08 degrees of a pole. At the old 0.95 threshold (about 71.8
  // degrees) a drawing and a target on opposite sides of that line are
  // measured in frames with unrelated zero angles, inventing a large twist
  // (the Svalbard anchor, test B6).
  const up = Math.abs(center[1]) > 0.999999 ? [1, 0, 0] : [0, 1, 0];
  const east0 = [up[1] * center[2] - up[2] * center[1], up[2] * center[0] - up[0] * center[2], up[0] * center[1] - up[1] * center[0]];
  const length = Math.hypot(...east0);
  const east = east0.map((value) => value / length);
  const north = [center[1] * east[2] - center[2] * east[1], center[2] * east[0] - center[0] * east[2], center[0] * east[1] - center[1] * east[0]];
  return { east, north };
}

function project(ring, center) {
  const frame = basis(center);
  return ring.map((point) => {
    const v = lonLatToVector(asLonLat(point));
    const k = Math.sqrt(2 / Math.max(1e-9, 1 + v[0] * center[0] + v[1] * center[1] + v[2] * center[2])) * EARTH_RADIUS_KM;
    return [k * (v[0] * frame.east[0] + v[1] * frame.east[1] + v[2] * frame.east[2]), k * (v[0] * frame.north[0] + v[1] * frame.north[1] + v[2] * frame.north[2])];
  });
}

function planarCentroidArea(points) {
  let area = 0; let cx = 0; let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]; const [x1, y1] = points[(i + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross; cx += (x0 + x1) * cross; cy += (y0 + y1) * cross;
  }
  area /= 2;
  return { area: Math.abs(area), cx: cx / (6 * area), cy: cy / (6 * area) };
}

function rasterize(points, half, resolution, output) {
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
}

function dilate(mask, resolution, radiusCells, distance, output) {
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
}

function iou(a, b) {
  let intersection = 0; let union = 0;
  for (let i = 0; i < a.length; i++) { union += a[i] | b[i]; intersection += a[i] & b[i]; }
  return union ? intersection / union : 0;
}

function principalMoments(points) {
  let mxx = 0; let mxy = 0; let myy = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]; const [x1, y1] = points[(i + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    mxx += cross * (x0 * x0 + x0 * x1 + x1 * x1);
    mxy += cross * (x0 * y0 + x0 * y1 + x1 * y0 + x1 * y1);
    myy += cross * (y0 * y0 + y0 * y1 + y1 * y1);
  }
  mxx /= 12; mxy /= 24; myy /= 12;
  if (mxx + myy < 0) { mxx = -mxx; mxy = -mxy; myy = -myy; }
  const trace = mxx + myy;
  const det = mxx * myy - mxy * mxy;
  const disc = Math.max(0, trace * trace / 4 - det);
  const l1 = trace / 2 + Math.sqrt(disc);
  const l2 = Math.max(0, trace / 2 - Math.sqrt(disc));
  return { l1, l2, angle: 0.5 * Math.atan2(2 * mxy, mxx - myy) };
}

export function elongationOf(points) {
  const { area } = planarCentroidArea(points);
  if (!(area > 0)) return 1;
  const { angle } = principalMoments(points);
  const cos = Math.cos(angle); const sin = Math.sin(angle);
  let min = Infinity; let max = -Infinity;
  for (const [x, y] of points) {
    const u = x * cos + y * sin;
    if (u < min) min = u;
    if (u > max) max = u;
  }
  const extent = max - min;
  return extent * extent / area;
}

function gestureExtents(points) {
  const { angle } = principalMoments(points);
  const cos = Math.cos(angle); const sin = Math.sin(angle);
  let u0 = Infinity; let u1 = -Infinity;
  for (const [x, y] of points) { const u = x * cos + y * sin; if (u < u0) u0 = u; if (u > u1) u1 = u; }
  const { area } = planarCentroidArea(points);
  const length = u1 - u0;
  return { length, width: area / Math.max(length, 1e-9), angle };
}

function stretchPairToCommonFrame(a, b) {
  const ea = gestureExtents(a);
  const eb = gestureExtents(b);
  const reference = { length: (ea.length + eb.length) / 2, width: (ea.width + eb.width) / 2 };
  const stretch = (points, e) => {
    const s1 = reference.length / Math.max(e.length, 1e-9);
    const s2 = reference.width / Math.max(e.width, 1e-9);
    const cos = Math.cos(e.angle); const sin = Math.sin(e.angle);
    return points.map(([x, y]) => {
      const u = (x * cos + y * sin) * s1;
      const v = (-x * sin + y * cos) * s2;
      return [u * cos - v * sin, u * sin + v * cos];
    });
  };
  return [stretch(a, ea), stretch(b, eb)];
}

export function shapeScore(draw, target, options = {}) {
  const { resolution, tolerance } = { ...DEFAULTS, ...options };
  const flatten = (ring) => {
    const points = project(ring, areaCentroid(ring));
    const { area, cx, cy } = planarCentroidArea(points);
    return { points: points.map(([x, y]) => [x - cx, y - cy]), area };
  };
  const targetFlat = flatten(target.map(asLonLat));
  const drawFlat = flatten(draw.map(asLonLat));
  if (!(targetFlat.area > 0) || !(drawFlat.area > 0)) {
    return {
      score: 0, twistDeg: 0, iouAtTwist: 0, stretchIouAtTwist: 0, gestureWeight: 0,
      elongation: 0, shapeMetric: SHAPE_METRIC_VERSION, rotationWeight: 0, resolution, toleranceKm: 0,
    };
  }
  const scale = Math.sqrt(targetFlat.area / drawFlat.area);
  const scaledDraw = drawFlat.points.map(([x, y]) => [x * scale, y * scale]);
  const radius = (points) => points.reduce((maximum, [x, y]) => Math.max(maximum, Math.hypot(x, y)), 0);
  const targetRadius = radius(targetFlat.points);
  const toleranceKm = tolerance * targetRadius;
  const half = (Math.max(targetRadius, radius(scaledDraw)) + toleranceKm) * 1.02;
  const cellKm = (2 * half) / resolution;
  const toleranceCells = toleranceKm / cellKm;
  const n = resolution * resolution;
  const raw = new Uint8Array(n); const distance = new Float32Array(n);
  const targetMask = new Uint8Array(n); const drawMask = new Uint8Array(n);
  rasterize(targetFlat.points, half, resolution, raw); dilate(raw, resolution, toleranceCells, distance, targetMask);

  const elongation = elongationOf(targetFlat.points);
  const gesture = gestureWeight(elongation);
  let gestureFrame = null;
  if (gesture > 0) {
    const [targetStretched, drawStretched] = stretchPairToCommonFrame(targetFlat.points, scaledDraw);
    const halfStretched = (Math.max(radius(targetStretched), radius(drawStretched)) + toleranceKm) * 1.02;
    const cellStretched = (2 * halfStretched) / resolution;
    const toleranceCellsStretched = toleranceKm / cellStretched;
    const targetMaskStretched = new Uint8Array(n); const drawMaskStretched = new Uint8Array(n);
    rasterize(targetStretched, halfStretched, resolution, raw);
    dilate(raw, resolution, toleranceCellsStretched, distance, targetMaskStretched);
    gestureFrame = { drawStretched, halfStretched, toleranceCellsStretched, targetMaskStretched, drawMaskStretched };
  }

  // Search procedure (design section 1.5): a dense 1 degree pass inside the
  // plus-or-minus-15 window (always weight 1), a weighted pass every 10
  // degrees outside it, then a plus-or-minus-9 degree refinement around the
  // best outside angle. IoU is cached by integer angle so an angle visited
  // twice (refinement can land back on an already-evaluated angle) is not
  // re-rasterised.
  const valueCache = new Map();
  const valueAt = (theta) => {
    const key = normalizeDeg(theta);
    if (valueCache.has(key)) return valueCache.get(key);
    const angle = key * Math.PI / 180; const cos = Math.cos(angle); const sin = Math.sin(angle);
    const rotated = scaledDraw.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]);
    rasterize(rotated, half, resolution, raw);
    dilate(raw, resolution, toleranceCells, distance, drawMask);
    const ordinary = iou(drawMask, targetMask);
    let stretch = 0;
    if (gestureFrame) {
      const { drawStretched, halfStretched, toleranceCellsStretched, targetMaskStretched, drawMaskStretched } = gestureFrame;
      rasterize(drawStretched.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]), halfStretched, resolution, raw);
      dilate(raw, resolution, toleranceCellsStretched, distance, drawMaskStretched);
      stretch = iou(drawMaskStretched, targetMaskStretched);
    }
    const value = { blended: ordinary + gesture * Math.max(0, stretch - ordinary), ordinary, stretch };
    valueCache.set(key, value);
    return value;
  };

  let best = null;
  const consider = (theta, value, weight) => {
    const key = normalizeDeg(theta);
    const weighted = value.blended * weight;
    if (!best || weighted > best.weighted) best = { theta: key, ...value, weight, weighted };
    return weighted;
  };

  for (let theta = -15; theta <= 15; theta++) consider(theta, valueAt(theta), 1);

  let bestOutsideTheta = null; let bestOutsideWeighted = -1;
  for (let theta = 20; theta <= 340; theta += 10) {
    const key = normalizeDeg(theta);
    const weight = rotationWeight(foldDelta(key));
    const weighted = consider(key, valueAt(key), weight);
    if (weighted > bestOutsideWeighted) { bestOutsideWeighted = weighted; bestOutsideTheta = key; }
  }

  if (bestOutsideWeighted > 0) {
    for (let offset = -9; offset <= 9; offset++) {
      if (offset === 0) continue;
      const key = normalizeDeg(bestOutsideTheta + offset);
      consider(key, valueAt(key), rotationWeight(foldDelta(key)));
    }
  }

  return {
    score: clamp01(best.weighted),
    twistDeg: toSignedTwist(best.theta),
    iouAtTwist: best.ordinary,
    stretchIouAtTwist: best.stretch,
    gestureWeight: gesture,
    elongation,
    shapeMetric: SHAPE_METRIC_VERSION,
    rotationWeight: best.weight,
    resolution,
    toleranceKm,
  };
}

export function scoreDrawing(draw, target, options = {}) {
  const drawLonLat = draw.map((point) => point.length === 3 ? globeVectorToLonLat(point) : point);
  const targetLonLat = target.silhouette.map(asLonLat);
  const drawAreaKm2 = polygonArea(drawLonLat);
  const targetAreaKm2 = target.areaKm2 || polygonArea(targetLonLat);
  const size = sizeScore(drawAreaKm2, targetAreaKm2);
  const distanceKm = angularDistance(areaCentroid(drawLonLat), areaCentroid(targetLonLat)) * EARTH_RADIUS_KM;
  const shape = shapeScore(drawLonLat, targetLonLat, options);
  // options.date is the round's own Daily date key; it picks the version.
  const scoreVersion = sketchVersionForDate(options.date);
  const proximity = proximityScore(distanceKm, targetAreaKm2, scoreVersion);
  const total = totalDrawScore(size, shape.score, proximity);
  return {
    total, band: drawScoreBand(total), size, shape: shape.score, proximity,
    shapeMetric: SHAPE_METRIC_VERSION, scoreVersion,
    displayed: { size: Math.round(size * 1000), shape: Math.round(shape.score * 1000), location: Math.round(proximity * 1000) },
    raw: {
      drawAreaKm2, targetAreaKm2, distanceKm,
      twistDeg: shape.twistDeg, iouAtTwist: shape.iouAtTwist, stretchIouAtTwist: shape.stretchIouAtTwist,
      gestureWeight: shape.gestureWeight, elongation: shape.elongation, shapeMetric: shape.shapeMetric,
      rotationWeight: shape.rotationWeight,
      rasterResolution: shape.resolution, toleranceKm: shape.toleranceKm,
    },
  };
}
