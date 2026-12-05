import {
  boundingCap, combinedBoundingCap, globeVectorToLonLat, lonLatToGlobeVector, vectorToLonLat,
} from './draw-geometry.js';

export function solveDrawRevealCap(target, vectors, paddingDeg = 4) {
  const drawingCap = boundingCap(vectors.map(globeVectorToLonLat));
  const targetCap = target.boundingCap
    ? { center: target.boundingCap.center.map((value) => value / Math.hypot(...target.boundingCap.center)), radiusDeg: target.boundingCap.radiusDeg }
    : boundingCap(target.silhouette);
  const combinedCap = combinedBoundingCap(drawingCap, targetCap);
  const cap = combinedCap.radiusDeg > targetCap.radiusDeg + 25 ? targetCap : combinedCap;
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
