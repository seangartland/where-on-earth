// Reveal-only presentation: these styles are derived for the current painted
// set and are deliberately never persisted with a drawing or identity.
export const REVEAL_LINE_STYLES = Object.freeze([
  Object.freeze({ name: 'solid', dash: null, glow: false }),
  Object.freeze({ name: 'dash', dash: '12 6', glow: false }),
  Object.freeze({ name: 'dot', dash: '0.1 7', glow: false }),
  Object.freeze({ name: 'dash-dot', dash: '12 5 0.1 5', glow: false }),
  Object.freeze({ name: 'glow', dash: null, glow: true }),
]);

function linear(channel) { const n = Number.parseInt(channel, 16) / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }
function oklab(hex) {
  const value = String(hex || '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(value)) return [0, 0, 0];
  const r = linear(value.slice(0, 2)); const g = linear(value.slice(2, 4)); const b = linear(value.slice(4, 6));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
export function revealInksCollide(a, b) {
  const one = oklab(a); const two = oklab(b);
  return Math.hypot(one[0] - two[0], one[1] - two[1], one[2] - two[2]) < .10;
}

// `you` is evaluated first even if the selected layer is painted last. Thus
// a viewer never receives a pattern, while later colliding friends do.
export function assignRevealLineStyles(layers) {
  const ordered = [...layers].sort((a, b) => Number(Boolean(b.you)) - Number(Boolean(a.you)));
  const assigned = new Map();
  for (const layer of ordered) {
    if (layer.you) { assigned.set(layer.key, REVEAL_LINE_STYLES[0]); continue; }
    const used = new Set(ordered.filter((prior) => assigned.has(prior.key) && revealInksCollide(layer.color, prior.color)).map((prior) => assigned.get(prior.key).name));
    assigned.set(layer.key, REVEAL_LINE_STYLES.find((style) => !used.has(style.name)) || REVEAL_LINE_STYLES[0]);
  }
  return layers.map((layer) => ({ ...layer, lineStyle: assigned.get(layer.key) || REVEAL_LINE_STYLES[0] }));
}
