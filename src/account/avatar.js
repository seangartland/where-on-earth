import { SEAL_DISC_COLORS, contrastTextColor, resolveSealDisc } from './seal-palette.js';

// The shared palette (seal-palette.js), under the name the seal code uses.
export const SEAL_DISCS = SEAL_DISC_COLORS;
const METALS = { bronze: ['#6b3d13', '#a9713a'], silver: ['#8f979f', '#e8ecf0'], gold: ['#b27c20', '#ffc76a'] };
const svg = (tag, attrs = {}) => { const node = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value)); return node; };
export const initialsFor = (name) => { const words = String(name || '').trim().split(/\s+/).filter(Boolean); return (words.length > 1 ? words.slice(0, 2).map((word) => word[0]).join('') : words[0]?.[0] || 'T').toUpperCase(); };
export function sealConfig(loadout = {}, name = '') { const value = loadout?.v === 2 ? loadout : {}; return { v: 2, initials: /^[A-Za-z]{1,2}$/.test(value.initials || '') ? value.initials.toUpperCase() : initialsFor(name), disc: resolveSealDisc(value.disc), ring: ['level', 'bronze', 'silver', 'gold'].includes(value.ring) ? value.ring : 'level', ...(value.discChosen === true ? { discChosen: true } : {}) }; }
export function avatarName(id = '') { return String(id).split('-').map((word) => word[0]?.toUpperCase() + word.slice(1)).join(' '); }
export function renderAvatar(loadout, size = 48, opts = {}) {
  const config = sealConfig(loadout, opts.name); const level = Number(opts.level) || 1; const compact = Boolean(opts.compact); const metal = config.ring === 'level' ? (level >= 10 ? 'gold' : level >= 5 ? 'silver' : 'bronze') : config.ring; const [dark, light] = METALS[metal];
  const wrap = document.createElement('span'); wrap.className = `paper-atlas-avatar${compact ? ' compact' : ''}`; wrap.style.width = `${size}px`; wrap.style.height = `${size}px`;
  const image = svg('svg', { viewBox: '0 0 100 100', role: 'img', 'aria-label': `${config.initials} seal` }); const gradientId = `seal-${Math.random().toString(36).slice(2)}`; const gradient = svg('linearGradient', { id: gradientId, x1: 0, y1: 0, x2: 1, y2: 1 }); gradient.append(svg('stop', { offset: '0%', 'stop-color': dark }), svg('stop', { offset: '100%', 'stop-color': light }));
  const defs = svg('defs'); defs.append(gradient); image.append(defs, svg('circle', { cx: 50, cy: 50, r: 48, fill: dark }), svg('circle', { cx: 50, cy: 50, r: 46, fill: `url(#${gradientId})` }), svg('circle', { cx: 50, cy: 50, r: 42, fill: SEAL_DISCS[config.disc] }));
  const letters = svg('text', { x: 50, y: 65, fill: contrastTextColor(SEAL_DISCS[config.disc], '#f6edd8', '#21152f'), 'font-family': 'Luckiest Guy, sans-serif', 'font-size': 44, 'text-anchor': 'middle' }); letters.textContent = config.initials; image.append(letters); wrap.append(image); return wrap;
}
