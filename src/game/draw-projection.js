// The one culled projection for every Sketch line on the globe: the live
// completed stroke, a stored or friend drawing, and each results layer.
// `project` maps a vector to { x, y, facing }. Points behind the globe never
// bridge across the limb; a drawing entirely on the far side yields ''.
// A closed ring that is fully visible keeps its `Z`; a partly hidden one is
// walked from just after a hidden point, so the run that crosses the ring's
// start and end stays one piece.
export function facingPathData(vectors, project, closed = false) {
  const points = vectors.map(project);
  if (!points.length) return '';
  const line = (run) => `M${run.map((p) => `${p.x},${p.y}`).join(' L')}`;
  const firstHidden = points.findIndex((point) => !point.facing);
  if (firstHidden < 0) return `${line(points)}${closed && points.length > 2 ? ' Z' : ''}`;
  const ordered = closed ? [...points.slice(firstHidden + 1), ...points.slice(0, firstHidden + 1)] : points;
  const runs = [];
  let run = [];
  for (const point of ordered) {
    if (point.facing) run.push(point);
    else if (run.length) { runs.push(run); run = []; }
  }
  if (run.length) runs.push(run);
  return runs.map(line).join(' ');
}
