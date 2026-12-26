// A stored Sketch drawing as a small inline SVG: your drawing in your ink over
// the faint true outline. This is the geometry of the Mockup B reference
// (mk-sketch-reference.mjs): the target silhouette is projected equirectangular
// with its longitude scaled by cos(mean latitude). The union of the outline's
// and the drawing's bounds is fitted to a square with 12% padding, and both go
// through the same transform, so the drawing sits where it was drawn relative
// to the outline and neither is ever clipped.
const TRUTH = '#b9f7ff';

function unwrapLongitudes(points, centre) {
  return points.map(([lon, lat]) => {
    let value = lon;
    while (value - centre > 180) value -= 360;
    while (value - centre < -180) value += 360;
    return [value, lat];
  });
}

const pairs = (points) => (Array.isArray(points) ? points.filter((point) => Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1])) : []);

// `target.silhouette` and `points` are [lon, lat] pairs. Returns '' when the
// target has no usable silhouette.
export function drawingThumbSvg(target, points, ink, size = 28, { stroke = 1.5 } = {}) {
  const outline = pairs(target?.silhouette);
  if (outline.length < 3) return '';
  const centre = outline.reduce((sum, point) => sum + point[0], 0) / outline.length;
  const lat0 = outline.reduce((sum, point) => sum + point[1], 0) / outline.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const project = (list) => unwrapLongitudes(list, centre).map(([lon, lat]) => [lon * k, -lat]);
  const shape = project(outline);
  const rawDrawn = project(pairs(points));
  // Fit the union of the outline and the drawing, so both are always fully
  // inside the square at one shared scale. A lone point is not a drawing.
  const bounded = rawDrawn.length > 1 ? shape.concat(rawDrawn) : shape;
  const xs = bounded.map((point) => point[0]);
  const ys = bounded.map((point) => point[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = size * 0.12;
  const scale = (size - 2 * pad) / (Math.max(x1 - x0, y1 - y0) || 1);
  const ox = (size - (x1 - x0) * scale) / 2;
  const oy = (size - (y1 - y0) * scale) / 2;
  const fit = (list) => list.map(([x, y]) => [ox + (x - x0) * scale, oy + (y - y0) * scale]);
  const path = (list, close) => list.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + (close ? 'Z' : '');
  const drawn = fit(rawDrawn);
  const drawing = drawn.length > 1
    ? `<path d="${path(drawn, false)}" fill="none" stroke="${ink || '#f3e7d3'}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>`
    : '';
  return `<svg class="draw-thumb" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><path d="${path(fit(shape), true)}" fill="none" stroke="${TRUTH}" stroke-opacity=".38" stroke-width="1" stroke-linejoin="round"/>${drawing}</svg>`;
}
