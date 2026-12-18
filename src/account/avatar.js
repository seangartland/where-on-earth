import { SEAL_DISC_COLORS, contrastTextColor, resolveSealDisc } from './seal-palette.js';

// The shared palette (seal-palette.js), under the name the seal code uses.
export const SEAL_DISCS = SEAL_DISC_COLORS;
const METALS = { bronze: ['#6b3d13', '#a9713a'], silver: ['#8f979f', '#e8ecf0'], gold: ['#b27c20', '#ffc76a'] };
const svg = (tag, attrs = {}) => { const node = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value)); return node; };
export const initialsFor = (name) => { const words = String(name || '').trim().split(/\s+/).filter(Boolean); return (words.length > 1 ? words.slice(0, 2).map((word) => word[0]).join('') : words[0]?.[0] || 'T').toUpperCase(); };
export function sealConfig(loadout = {}, name = '') { const value = loadout?.v === 2 ? loadout : {}; return { v: 2, initials: /^[A-Za-z]{1,2}$/.test(value.initials || '') ? value.initials.toUpperCase() : initialsFor(name), disc: resolveSealDisc(value.disc), ring: ['level', 'bronze', 'silver', 'gold'].includes(value.ring) ? value.ring : 'level', topper: ['santa-hat', 'antlers'].includes(value.topper) ? value.topper : null, ...(value.discChosen === true ? { discChosen: true } : {}) }; }
export function avatarName(id = '') { return String(id).split('-').map((word) => word[0]?.toUpperCase() + word.slice(1)).join(' '); }
function topperGlyph(topper) {
  const group = svg('g'); const add = (tag, attrs) => group.append(svg(tag, attrs));
  if (topper === 'santa-hat') { add('path', { d: 'M34 27c5-16 21-23 38-17-8 4-11 12-9 18z', fill: '#c7362f' }); add('circle', { cx: 73, cy: 11, r: 5, fill: '#fff7e8' }); add('path', { d: 'M33 25h34c3 0 4 7 0 8H34c-4-1-4-7-1-8z', fill: '#fff7e8' }); }
  if (topper === 'antlers') { add('path', { d: 'M42 28V11m0 8-8-7m8 1 7-7M58 28V11m0 8 8-7m-8 1-7-7', fill: 'none', stroke: '#c08a58', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); }
  return group;
}
export function renderAvatar(loadout, size = 48, opts = {}) {
  const config = sealConfig(loadout, opts.name); const level = Number(opts.level) || 1; const compact = Boolean(opts.compact); const metal = config.ring === 'level' ? (level >= 10 ? 'gold' : level >= 5 ? 'silver' : 'bronze') : config.ring; const [dark, light] = METALS[metal]; const topped = !compact && config.topper;
  const wrap = document.createElement('span'); wrap.className = `paper-atlas-avatar${compact ? ' compact' : ''}`; wrap.style.width = `${size}px`; wrap.style.height = `${size}px`;
  const image = svg('svg', { viewBox: '0 0 100 100', role: 'img', 'aria-label': `${config.initials} seal` }); const gradientId = `seal-${Math.random().toString(36).slice(2)}`; const gradient = svg('linearGradient', { id: gradientId, x1: 0, y1: 0, x2: 1, y2: 1 }); gradient.append(svg('stop', { offset: '0%', 'stop-color': dark }), svg('stop', { offset: '100%', 'stop-color': light }));
  const cy = topped ? 59 : 50; const outer = topped ? 39 : 48; const inner = topped ? 37 : 46; const disc = topped ? 33 : 42;
  const defs = svg('defs'); defs.append(gradient); image.append(defs, svg('circle', { cx: 50, cy, r: outer, fill: dark }), svg('circle', { cx: 50, cy, r: inner, fill: `url(#${gradientId})` }), svg('circle', { cx: 50, cy, r: disc, fill: SEAL_DISCS[config.disc] }));
  const letters = svg('text', { x: 50, y: topped ? 65 : 65, fill: contrastTextColor(SEAL_DISCS[config.disc], '#f6edd8', '#21152f'), 'font-family': 'Luckiest Guy, sans-serif', 'font-size': topped ? 34 : 44, 'text-anchor': 'middle' }); letters.textContent = config.initials; image.append(letters); if (topped) image.append(topperGlyph(config.topper)); wrap.append(image); return wrap;
}
