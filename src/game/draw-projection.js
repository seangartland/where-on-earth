// Builds independent visible path segments. Points behind the globe never
// bridge across the limb, and an entirely far-side drawing yields no path.
export function facingPathData(vectors, project) {
  const segments = [];
  let segment = [];
  for (const vector of vectors) {
    const point = project(vector);
    if (point.facing) segment.push([point.x, point.y]);
    else if (segment.length) { segments.push(segment); segment = []; }
  }
  if (segment.length) segments.push(segment);
  return segments.map((points) => `M${points.map((p) => `${p[0]},${p[1]}`).join(' L')}`).join(' ');
}
