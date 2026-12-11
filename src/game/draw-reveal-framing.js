import {
  boundingCap, combinedBoundingCap, globeVectorToLonLat, lonLatToGlobeVector, vectorToLonLat,
} from './draw-geometry.js';

export function solveDrawRevealCap(target, vectors, paddingDeg = 4) {
  const drawingCap = boundingCap(vectors.map(globeVectorToLonLat));
  const targetCap = target.boundingCap
    ? { center: target.boundingCap.center.map((value) => value / Math.hypot(...target.boundingCap.center)), radiusDeg: target.boundingCap.radiusDeg }
    : boundingCap(target.silhouette);
  const combinedCap = combinedBoundingCap(drawingCap, targetCap);
  // Show the drawing and the truth together whenever one hemisphere can
  // hold them (Sean, 2026-12-10: a friend's far-off guess vanished because
  // this gave up 25 degrees past the target). Only a near-antipodal guess,
  // which no camera can frame with the answer, falls back to the target.
  const cap = combinedCap.radiusDeg + paddingDeg > 84 ? targetCap : combinedCap;
  return { ...cap, radiusDeg: cap.radiusDeg + paddingDeg };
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
