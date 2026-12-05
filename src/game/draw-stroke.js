import { EARTH_RADIUS_KM } from './draw-geometry.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function resampleStroke(vectors, spacingKm = 25) {
  if (vectors.length < 2) return vectors.map((v) => [...v]);
  const out = [[...vectors[0]]];
  const spacing = spacingKm / EARTH_RADIUS_KM;
  for (let i = 1; i < vectors.length; i++) {
    const a = vectors[i - 1]; const b = vectors[i];
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
    const steps = Math.max(1, Math.ceil(angle / spacing));
    const sin = Math.sin(angle);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      if (angle < 1e-7) out.push([...b]);
      else {
        const p = a.map((value, k) => value * Math.sin((1 - t) * angle) / sin + b[k] * Math.sin(t * angle) / sin);
        const n = Math.hypot(...p); out.push(p.map((value) => value / n));
      }
    }
  }
  return out;
}

function orientation(a, b, c) { return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); }
function intersects(a, b, c, d) { return orientation(a, b, c) !== orientation(a, b, d) && orientation(c, d, a) !== orientation(c, d, b); }

export function firstSelfIntersection(points) {
  for (let i = 0; i < points.length - 1; i++) for (let j = i + 2; j < points.length - 1; j++) {
    if (i === 0 && j === points.length - 2) continue;
    if (intersects(points[i], points[i + 1], points[j], points[j + 1])) return [i, j];
  }
  return null;
}

function planarArea(points) {
  return Math.abs(points.reduce((sum, p, i) => sum + p[0] * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * p[1], 0) / 2);
}

export function repairLargestFace(points, vectors) {
  const crossing = firstSelfIntersection([...points, points[0]]);
  if (!crossing) return { points, vectors, repaired: false };
  const [i, j] = crossing;
  const aPoints = points.slice(i + 1, j + 1);
  const bPoints = [...points.slice(j + 1), ...points.slice(0, i + 1)];
  const keepA = planarArea(aPoints) >= planarArea(bPoints);
  return { points: keepA ? aPoints : bPoints, vectors: keepA ? vectors.slice(i + 1, j + 1) : [...vectors.slice(j + 1), ...vectors.slice(0, i + 1)], repaired: true };
}
