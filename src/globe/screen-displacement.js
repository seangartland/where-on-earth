// Presentation geometry deliberately has no renderer dependency so its
// screen-point cap can be tested without a WebGL scene.
export function capScreenDisplacement(x, y, sealSize) {
  const maximum = 1.5 * sealSize;
  const length = Math.hypot(x, y);
  if (!length || length <= maximum) return { x, y };
  return { x: x * maximum / length, y: y * maximum / length };
}
