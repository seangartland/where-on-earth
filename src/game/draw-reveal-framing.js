import { boundingCap, combinedBoundingCap, globeVectorToLonLat } from './draw-geometry.js';

export function solveDrawRevealCap(target, vectors, paddingDeg = 4) {
  const drawingCap = boundingCap(vectors.map(globeVectorToLonLat));
  const targetCap = target.boundingCap
    ? { center: target.boundingCap.center.map((value) => value / Math.hypot(...target.boundingCap.center)), radiusDeg: target.boundingCap.radiusDeg }
    : boundingCap(target.silhouette);
  const combinedCap = combinedBoundingCap(drawingCap, targetCap);
  const cap = combinedCap.radiusDeg > targetCap.radiusDeg + 25 ? targetCap : combinedCap;
  return { ...cap, radiusDeg: cap.radiusDeg + paddingDeg };
}
