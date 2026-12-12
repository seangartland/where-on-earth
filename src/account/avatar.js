export const SEAL_DISCS = Object.freeze({
  navy: '#1e4e9c', burgundy: '#7a2230', forest: '#1f4d3a', charcoal: '#2b2f36',
  pink: '#FF4D8D', orange: '#FF8A3D', gold: '#FFC93D', blue: '#3D7BFF',
  violet: '#9D6BFF', lime: '#8CE83D', red: '#FF3B30', cyan: '#22C7D6',
});
export const SEAL_MOTIFS = Object.freeze(['globe', 'plane', 'compass', 'camera', 'mountain', 'star']);
const METALS = { bronze: ['#6b3d13', '#a9713a'], silver: ['#8f979f', '#e8ecf0'], gold: ['#b27c20', '#ffc76a'] };
const svg = (tag, attrs = {}) => { const node = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value)); return node; };
export const initialsFor = (name) => { const words = String(name || '').trim().split(/\s+/).filter(Boolean); return (words.length > 1 ? words.slice(0, 2).map((word) => word[0]).join('') : words[0]?.[0] || 'T').toUpperCase(); };
export function relativeLuminance(hex) {
  const value = String(hex).replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(value)) return 0;
  const channel = (pair) => { const n = Number.parseInt(pair, 16) / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(value.slice(0, 2)) + 0.7152 * channel(value.slice(2, 4)) + 0.0722 * channel(value.slice(4, 6));
}
// Black has the higher WCAG contrast above this exact crossover.
export const CONTRAST_CROSSOVER = Math.sqrt(0.0525) - 0.05;
export function contrastTextColor(background) { return relativeLuminance(background) > CONTRAST_CROSSOVER ? '#000000' : '#ffffff'; }
export function sealDiscColor(seal) { return SEAL_DISCS[seal?.disc] || SEAL_DISCS.navy; }
export function sealConfig(loadout = {}, name = '') { const value = loadout?.v === 2 ? loadout : {}; return { v: 2, initials: /^[A-Za-z]{1,2}$/.test(value.initials || '') ? value.initials.toUpperCase() : initialsFor(name), disc: SEAL_DISCS[value.disc] ? value.disc : 'navy', motif: SEAL_MOTIFS.includes(value.motif) ? value.motif : 'globe', ring: ['level', 'bronze', 'silver', 'gold'].includes(value.ring) ? value.ring : 'level', topper: ['santa-hat', 'antlers'].includes(value.topper) ? value.topper : null, ...(value.discChosen === true ? { discChosen: true } : {}) }; }
export function avatarName(id = '') { return String(id).split('-').map((word) => word[0]?.toUpperCase() + word.slice(1)).join(' '); }
function motifGlyph(motif) {
  const group = svg('g', { fill: 'none', stroke: '#ffc76a', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); const add = (tag, attrs) => group.append(svg(tag, attrs));
  if (motif === 'globe') { add('circle', { cx: 50, cy: 71, r: 5 }); add('ellipse', { cx: 50, cy: 71, rx: 2.2, ry: 5 }); add('path', { d: 'M45 71h10' }); }
  if (motif === 'plane') add('path', { d: 'M44 73l12-6-5 12-2-5zM49 74l-4 3' });
  if (motif === 'compass') add('path', { d: 'M50 65l2 4 4 2-4 2-2 4-2-4-4-2 4-2z' });
  if (motif === 'camera') { add('rect', { x: 44, y: 67, width: 12, height: 8, rx: 1.5 }); add('path', { d: 'M47 67l1-2h4l1 2' }); add('circle', { cx: 50, cy: 71, r: 2 }); }
  if (motif === 'mountain') { add('path', { d: 'M43 76l5-9 3 5 2-3 4 7zM48 67l1 2 1-1' }); }
  if (motif === 'star') add('path', { fill: '#ffc76a', d: 'M50 64.5l1.8 4 4.3.4-3.2 2.8.9 4.3-3.8-2.2-3.8 2.2.9-4.3-3.2-2.8 4.3-.4z' });
  return group;
}
function topperGlyph(topper) {
  const group = svg('g'); const add = (tag, attrs) => group.append(svg(tag, attrs));
  if (topper === 'santa-hat') { add('path', { d: 'M34 27c5-16 21-23 38-17-8 4-11 12-9 18z', fill: '#c7362f' }); add('circle', { cx: 73, cy: 11, r: 5, fill: '#fff7e8' }); add('path', { d: 'M33 25h34c3 0 4 7 0 8H34c-4-1-4-7-1-8z', fill: '#fff7e8' }); }
  if (topper === 'antlers') { add('path', { d: 'M42 28V11m0 8-8-7m8 1 7-7M58 28V11m0 8 8-7m-8 1-7-7', fill: 'none', stroke: '#75431f', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); }
  return group;
}
export function renderAvatar(loadout, size = 48, opts = {}) {
  const config = sealConfig(loadout, opts.name); const level = Number(opts.level) || 1; const compact = Boolean(opts.compact); const metal = config.ring === 'level' ? (level >= 10 ? 'gold' : level >= 5 ? 'silver' : 'bronze') : config.ring; const [dark, light] = METALS[metal]; const topped = !compact && config.topper;
  const wrap = document.createElement('span'); wrap.className = `paper-atlas-avatar${compact ? ' compact' : ''}`; wrap.style.width = `${size}px`; wrap.style.height = `${size}px`;
  const image = svg('svg', { viewBox: '0 0 100 100', role: 'img', 'aria-label': `${config.initials} seal` }); const gradientId = `seal-${Math.random().toString(36).slice(2)}`; const gradient = svg('linearGradient', { id: gradientId, x1: 0, y1: 0, x2: 1, y2: 1 }); gradient.append(svg('stop', { offset: '0%', 'stop-color': dark }), svg('stop', { offset: '100%', 'stop-color': light }));
  const cy = topped ? 59 : 50; const outer = topped ? 39 : 48; const inner = topped ? 37 : 46; const disc = topped ? 33 : 42;
  const defs = svg('defs'); defs.append(gradient); image.append(defs, svg('circle', { cx: 50, cy, r: outer, fill: dark }), svg('circle', { cx: 50, cy, r: inner, fill: `url(#${gradientId})` }), svg('circle', { cx: 50, cy, r: disc, fill: SEAL_DISCS[config.disc] }));
  const letters = svg('text', { x: 50, y: topped ? 68 : 60, fill: contrastTextColor(SEAL_DISCS[config.disc]), 'font-family': 'Luckiest Guy, sans-serif', 'font-size': topped ? 29 : 34, 'text-anchor': 'middle' }); letters.textContent = config.initials; image.append(letters); if (size >= 40) { const motif = motifGlyph(config.motif); if (topped) motif.setAttribute('transform', 'translate(5 9) scale(.9 1)'); image.append(motif); } if (topped) image.append(topperGlyph(config.topper)); wrap.append(image); return wrap;
}
