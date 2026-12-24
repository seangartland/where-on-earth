// Far reveal planner for Sketch (Opus answer 2026-12-22, ruled Adopt 2026-12-24).
//
// Pure data and geometry, no DOM and no three.js, so the decision, the flight
// timing and the path are all testable in node. The shape is the shared
// planner Opus described: planReveal(guess centroid, answer geometry, scored
// distance) -> near | far. Only the Sketch reveal calls it in this build; Pin
// moves onto it later.
//
// All vectors here are plain [x, y, z] unit arrays in one frame (the caller
// uses globe-local vectors). Nothing below depends on which frame that is.

export const FAR_REVEAL_KM = 2000;
export const SIZE_GUARD_FRACTION = 0.25;
export const HOLD_MS = 300;
export const REDUCED_FADE_MS = 200;
export const WHOLE_GLOBE_FULL_KM = 8000;
export const ANTIPODAL_DEG = 179;
export const TRAIL_DASH_PT = { on: 6, off: 4 };
export const TRAIL_WIDTH_PT = 2;
export const TRAIL_OPACITY = 0.7;

const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v) => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
const angleBetween = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));

// Flight length: 700 ms up to 1200 ms, linear in distance over 20,000 km.
export function flightDurationMs(distanceKm) {
  return clamp(700 + 500 * (distanceKm / 20000), 700, 1200);
}

// Zoom-out peak at the flight midpoint: from the start zoom toward the whole
// globe, fully at 8,000 km and beyond. "Zoom" is whatever scalar the caller
// flies (camera distance); the lerp is linear in it.
export function flightPeakZoom(startZoom, wholeGlobeZoom, distanceKm) {
  const k = Math.min(1, distanceKm / WHOLE_GLOBE_FULL_KM);
  return startZoom + (wholeGlobeZoom - startZoom) * k;
}

export function easeInOutCubic(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - ((-2 * u + 2) ** 3) / 2;
}

// Zoom at progress t (already eased for position): out to the peak at the
// midpoint and back to the end zoom. Piecewise over the eased progress, with
// a smooth sine bump so the in and out halves share the peak.
export function flightZoomAt(t, startZoom, peakZoom, endZoom) {
  const u = clamp(t, 0, 1);
  const base = startZoom + (endZoom - startZoom) * u;
  const peakBase = startZoom + (endZoom - startZoom) * 0.5;
  return base + (peakZoom - peakBase) * Math.sin(Math.PI * u);
}

function slerp(a, b, t) {
  const omega = angleBetween(a, b);
  if (omega < 1e-9) return a.slice();
  const s = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / s;
  const wb = Math.sin(t * omega) / s;
  return norm([wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]]);
}

// The great-circle route from a to b as a function of t in [0, 1]. Past 179
// degrees of separation the circle is undefined, so the route goes over the
// pole nearer the answer (sign of b's y; the up axis, deterministic on a tie).
export function flightPath(a, b) {
  const sepDeg = angleBetween(a, b) / RAD;
  if (sepDeg <= ANTIPODAL_DEG) {
    return { viaPole: false, lengthRad: angleBetween(a, b), at: (t) => slerp(a, b, clamp(t, 0, 1)) };
  }
  const pole = [0, b[1] < 0 ? -1 : 1, 0];
  const first = angleBetween(a, pole);
  const second = angleBetween(pole, b);
  const total = first + second || 1;
  return {
    viaPole: true,
    lengthRad: total,
    at: (t) => {
      const s = clamp(t, 0, 1) * total;
      return s <= first ? slerp(a, pole, first ? s / first : 1) : slerp(pole, b, second ? (s - first) / second : 1);
    },
  };
}

// Points along the route from the start up to progress t, for the trail line.
// The head is the camera centre; the tail is always the sketch centroid.
export function trailPoints(path, t, stepRad = 2 * RAD) {
  const head = clamp(t, 0, 1);
  const steps = Math.max(1, Math.ceil((path.lengthRad * head) / stepRad));
  const out = [];
  for (let i = 0; i <= steps; i++) out.push(path.at((head * i) / steps));
  return out;
}

// On-screen longest side of an outline, from points already projected to
// screen space ({ x, y, facing }). Points on the far side are ignored; an
// outline with none facing has no measurable size (0), which trips the guard.
export function projectedLongestSide(projected) {
  const facing = projected.filter((p) => p.facing);
  if (!facing.length) return 0;
  const xs = facing.map((p) => p.x);
  const ys = facing.map((p) => p.y);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

export function sizeGuardTrips(longestSidePx, safeWidthPx) {
  return longestSidePx < SIZE_GUARD_FRACTION * safeWidthPx;
}

// The one decision. distanceKm is the scored (Location) distance; sizeProbe is
// a thunk returning the answer's on-screen longest side under the existing
// frame-both solve, only called below the threshold. Returns the plan the
// reveal runs.
export function planReveal({
  guessCentroid, answerCentroid, distanceKm, safeWidthPx, sizeProbe, reducedMotion = false,
}) {
  const overThreshold = distanceKm >= FAR_REVEAL_KM;
  const guardTripped = !overThreshold && typeof sizeProbe === 'function'
    ? sizeGuardTrips(sizeProbe(), safeWidthPx)
    : false;
  if (!overThreshold && !guardTripped) return { kind: 'near' };
  return {
    kind: 'far',
    reason: overThreshold ? 'distance' : 'size-guard',
    reducedMotion,
    holdMs: HOLD_MS,
    flightMs: reducedMotion ? 0 : flightDurationMs(distanceKm),
    fadeMs: reducedMotion ? REDUCED_FADE_MS : 0,
    path: flightPath(guessCentroid, answerCentroid),
    distanceKm,
  };
}
