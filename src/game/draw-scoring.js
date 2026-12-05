import {
  EARTH_RADIUS_KM, angularDistance, equivalentRadius, globeVectorToLonLat, lonLatToVector,
  polygonArea, sphericalCentroid, vectorToLonLat,
} from './draw-geometry.js';

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const asLonLat = (point) => point.length === 3 ? vectorToLonLat(point) : point;
const SHAPE_POINT_LIMIT = 128;

function simplifyRing(ring) {
  if (ring.length <= SHAPE_POINT_LIMIT) return ring;
  const step = ring.length / SHAPE_POINT_LIMIT;
  return Array.from({ length: SHAPE_POINT_LIMIT }, (_, index) => ring[Math.floor(index * step)]);
}

export function sizeScore(drawArea, targetArea) {
  if (!(drawArea > 0) || !(targetArea > 0)) return 0;
  return Math.min(drawArea, targetArea) / Math.max(drawArea, targetArea);
}

export function proximityScore(distanceKm, targetArea) {
  const scale = Math.max(equivalentRadius(targetArea), 100);
  return 2 ** -((distanceKm / scale) ** 2);
}

export function totalDrawScore(size, shape, proximity) {
  if (size <= 0 || shape <= 0 || proximity <= 0) return 0;
  return Math.round(1000 * Math.max(size, 0.001) ** 0.25
    * Math.max(shape, 0.001) ** 0.35 * Math.max(proximity, 0.001) ** 0.40);
}

export function drawScoreBand(score) {
  if (score >= 900) return 'Masterful';
  if (score >= 750) return 'Strong';
  if (score >= 500) return 'Recognizable';
  return 'Keep sketching';
}

function basis(center) {
  const up = Math.abs(center[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const east0 = [up[1] * center[2] - up[2] * center[1], up[2] * center[0] - up[0] * center[2], up[0] * center[1] - up[1] * center[0]];
  const en = Math.hypot(...east0);
  const east = east0.map((x) => x / en);
  const north = [center[1] * east[2] - center[2] * east[1], center[2] * east[0] - center[0] * east[2], center[0] * east[1] - center[1] * east[0]];
  return { east, north };
}

function equalAreaPoint(point, center, frame) {
  const v = lonLatToVector(asLonLat(point));
  const k = Math.sqrt(2 / Math.max(1e-9, 1 + v[0] * center[0] + v[1] * center[1] + v[2] * center[2]));
  return [k * (v[0] * frame.east[0] + v[1] * frame.east[1] + v[2] * frame.east[2]),
    k * (v[0] * frame.north[0] + v[1] * frame.north[1] + v[2] * frame.north[2])];
}

function pointInPolygon(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function bounds(ring) {
  const xs = ring.map((p) => p[0]); const ys = ring.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const half = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.575 || 0.01;
  return { minX: cx - half, minY: cy - half, size: half * 2 };
}

function mask(ring, window, resolution) {
  const result = new Uint8Array(resolution * resolution);
  for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
    const px = window.minX + (x + 0.5) * window.size / resolution;
    const py = window.minY + (y + 0.5) * window.size / resolution;
    if (pointInPolygon(px, py, ring)) result[y * resolution + x] = 1;
  }
  return result;
}

function iou(a, b) {
  let intersection = 0; let union = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] || b[i]) union++;
    if (a[i] && b[i]) intersection++;
  }
  return union ? intersection / union : 0;
}

export function shapeScore(draw, target, options = {}) {
  const resolution = options.resolution || 256;
  const targetLonLat = simplifyRing(target.map(asLonLat));
  const drawLonLat = simplifyRing(draw.map(asLonLat));
  const targetCenter = sphericalCentroid(targetLonLat);
  const drawCenter = sphericalCentroid(drawLonLat);
  const targetFrame = basis(targetCenter);
  const drawFrame = basis(drawCenter);
  const targetFlat = targetLonLat.map((point) => equalAreaPoint(point, targetCenter, targetFrame));
  let drawFlat = drawLonLat.map((point) => equalAreaPoint(point, drawCenter, drawFrame));
  const scale = Math.sqrt(polygonArea(targetLonLat) / polygonArea(drawLonLat));
  drawFlat = drawFlat.map(([x, y]) => [x * scale, y * scale]);
  const window = bounds(targetFlat);
  const targetMask = mask(targetFlat, window, resolution);
  const evaluate = (degrees) => {
    const angle = degrees * Math.PI / 180; const c = Math.cos(angle); const s = Math.sin(angle);
    const rotated = drawFlat.map(([x, y]) => [x * c - y * s, x * s + y * c]);
    return iou(mask(rotated, window, resolution), targetMask);
  };
  let best = { angle: 0, score: -1 };
  for (let angle = 0; angle < 360; angle += 5) {
    const score = evaluate(angle);
    if (score > best.score) best = { angle, score };
  }
  const coarse = best.angle;
  for (let offset = -5; offset <= 5; offset++) {
    const angle = (coarse + offset + 360) % 360;
    const score = evaluate(angle);
    if (score > best.score) best = { angle, score };
  }
  return { score: clamp01(best.score), twistDeg: best.angle, resolution };
}

export function scoreDrawing(draw, target, options = {}) {
  const drawLonLat = draw.map((point) => point.length === 3 ? globeVectorToLonLat(point) : point);
  const targetLonLat = target.silhouette.map(asLonLat);
  const drawAreaKm2 = polygonArea(drawLonLat);
  const targetAreaKm2 = target.areaKm2 || polygonArea(targetLonLat);
  const size = sizeScore(drawAreaKm2, targetAreaKm2);
  const drawCentroid = sphericalCentroid(drawLonLat);
  const targetCentroid = target.centroid || sphericalCentroid(targetLonLat);
  const distanceKm = angularDistance(drawCentroid, targetCentroid) * EARTH_RADIUS_KM;
  let shape;
  try {
    shape = shapeScore(drawLonLat, targetLonLat, { resolution: options.resolution || 8 });
  } catch (error) {
    if (options.noFallback) throw error;
    shape = shapeScore(drawLonLat, targetLonLat, { resolution: 128 });
    shape.fallback = true;
  }
  const proximity = proximityScore(distanceKm, targetAreaKm2);
  const total = totalDrawScore(size, shape.score, proximity);
  return {
    total, band: drawScoreBand(total), size, shape: shape.score, proximity,
    displayed: { size: Math.round(size * 1000), shape: Math.round(shape.score * 1000), location: Math.round(proximity * 1000) },
    raw: { drawAreaKm2, targetAreaKm2, distanceKm, twistDeg: shape.twistDeg, rasterResolution: shape.resolution, fallback: Boolean(shape.fallback) },
  };
}
