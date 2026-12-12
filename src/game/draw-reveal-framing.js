import {
  angularDistance, boundingCap, combinedBoundingCap, globeVectorToLonLat, lonLatToGlobeVector, vectorToLonLat,
} from './draw-geometry.js';

export function solveDrawRevealCap(target, vectors, paddingDeg = 4) {
  return drawRevealPlan(target, vectors, paddingDeg).initialCap;
}

// The results all-view (Sean, 2026-12-10): truth plus every drawing of the
// round. One hemisphere holds them all -> frame the combined cap of truth and
// every drawing (folded pairwise with the same combinedBoundingCap the single
// reveal uses). Otherwise the frame stays centred on truth and grows only to
// the drawings that honestly fit around it; the rest are reached by selecting
// their chip, which travels through the antipodal sequence.
export function solveDrawingsRevealPlan(target, drawingVectors, paddingDeg = 4) {
  const targetCap = revealTargetCap(target);
  const drawingCaps = drawingVectors.filter((vectors) => vectors?.length).map((vectors) => boundingCap(vectors.map(globeVectorToLonLat)));
  const allCap = [targetCap, ...drawingCaps].reduce((cap, next) => combinedBoundingCap(cap, next));
  if (allCap.radiusDeg + paddingDeg <= MAX_FRAME_DEG) {
    return { kind: 'fit-all', cap: { ...allCap, radiusDeg: allCap.radiusDeg + paddingDeg }, targetCap, drawingCaps, framed: drawingCaps.map((_, index) => index) };
  }
  const reach = drawingCaps.map((cap) => angularDistance(targetCap.center, cap.center) * DEG_PER_RAD + cap.radiusDeg);
  const framed = reach.flatMap((value, index) => (value + paddingDeg <= MAX_FRAME_DEG ? [index] : []));
  const radiusDeg = Math.max(targetCap.radiusDeg, ...framed.map((index) => reach[index]));
  return { kind: 'truth-centered', cap: { center: targetCap.center, radiusDeg: radiusDeg + paddingDeg }, targetCap, drawingCaps, framed };
}

const MAX_FRAME_DEG = 84;
const DEG_PER_RAD = 180 / Math.PI;

function revealTargetCap(target) {
  return target.boundingCap
    ? { center: target.boundingCap.center.map((value) => value / Math.hypot(...target.boundingCap.center)), radiusDeg: target.boundingCap.radiusDeg }
    : boundingCap(target.silhouette);
}

// Data-only decision shared by live reveals and saved/friend drawings.
export function drawRevealPlan(target, vectors, paddingDeg = 4, reducedMotion = false) {
  const drawingCap = boundingCap(vectors.map(globeVectorToLonLat));
  const targetCap = revealTargetCap(target);
  const combinedCap = combinedBoundingCap(drawingCap, targetCap);
  // Show the drawing and the truth together whenever one hemisphere can
  // hold them (Sean, 2026-12-10: a friend's far-off guess vanished because
  // this gave up 25 degrees past the target). Only a near-antipodal guess,
  // which no camera can frame with the answer, falls back to the target.
  const antipodal = combinedCap.radiusDeg + paddingDeg > 84;
  const padded = (cap) => ({ ...cap, radiusDeg: cap.radiusDeg + paddingDeg });
  const targetFrame = padded(targetCap);
  const drawingFrame = padded(drawingCap);
  const combinedFrame = padded(combinedCap);
  return {
    kind: reducedMotion ? 'reduced-motion' : antipodal ? 'antipodal' : 'fit',
    initialCap: antipodal || reducedMotion ? targetFrame : combinedFrame,
    targetCap: targetFrame,
    drawingCap: drawingFrame,
    wideCap: { ...combinedFrame, radiusDeg: 84 },
  };
}

// The cap solver uses asset-space geometry because targets are stored that way.
// frameRevealCap consumes Three.js globe-local vectors, so cross that boundary
// explicitly after all of the solver's asset-space math is complete.
export function assetCapToGlobeCap(cap) {
  return { ...cap, center: lonLatToGlobeVector(vectorToLonLat(cap.center)) };
}

export function solveGlobeDrawRevealCap(target, vectors, paddingDeg = 4) {
  return assetCapToGlobeCap(solveDrawRevealCap(target, vectors, paddingDeg));
}
