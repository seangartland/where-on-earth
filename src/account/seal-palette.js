// The one seal disc palette (Sean, 2026-12-10: one colour per player, the
// seal colour, serving the seal, the sketch line, chips and friends lists).
// Pure data and math, no DOM: the client imports it through avatar.js and
// the account worker imports it directly (account-worker/src/progression.js).
export const SEAL_DISC_COLORS = Object.freeze({
  red: '#D9302A', orange: '#F07C1E', gold: '#C99A06', green: '#2E9B3E',
  cyan: '#16AEC2', blue: '#3864F0', violet: '#A07CF8', magenta: '#C23CC6', pink: '#F2559C',
});
// The correct-answer ice is reserved: no seal disc may come within 0.25
// OKLab of it. Near-white and near-navy discs are never allowed.
export const TRUTH_COLOR = '#b9f7ff';
// The quieter counterpart for seals rendered off the globe. Keep this beside
// the vivid inks: globe drawing and pins deliberately continue to use those.
export const SEAL_DISC_TONES = Object.freeze({
  red: '#C35045', orange: '#DE7A31', gold: '#BF9000', green: '#3B9946',
  cyan: '#0DABBF', blue: '#4A6ECB', violet: '#9E82E9', magenta: '#AE5DAF', pink: '#DE6C9B',
});
export const SEAL_DISC_IDS = Object.freeze(Object.keys(SEAL_DISC_COLORS));
// Kept only for reading pre-palette loadouts. Never write these ids back.
export const SEAL_DISC_MIGRATIONS = Object.freeze({ navy: 'blue', burgundy: 'red', forest: 'green', lime: 'green', charcoal: 'blue' });
export function resolveSealDisc(disc, fallback = 'blue') {
  const resolved = SEAL_DISC_MIGRATIONS[disc] || disc;
  return SEAL_DISC_COLORS[resolved] ? resolved : fallback;
}
// Bright discs read as a sketch line on the dark globe. Accounts that never
// picked a disc get one of these, never one of the four dark originals.
const LEGACY_BRIGHT_SEAL_DISCS = Object.freeze(['pink', 'orange', 'gold', 'blue', 'violet', 'lime', 'red', 'cyan']);
export const BRIGHT_SEAL_DISCS = Object.freeze(['pink', 'orange', 'gold', 'blue', 'violet', 'green', 'red', 'cyan']);
// The retired Customize ink option, read only to migrate a player's pick.
export const LEGACY_INK_DISCS = Object.freeze({ 'ink-pink': 'pink', 'ink-orange': 'orange', 'ink-gold': 'gold', 'ink-blue': 'blue', 'ink-violet': 'violet', 'ink-lime': 'green', 'ink-red': 'red' });

// Stable and distinct per account (FNV-1a), so friends who never picked
// a disc are spread over the bright discs instead of all being pink.
export function stableSealDisc(accountId) {
  let hash = 2166136261;
  for (const char of String(accountId)) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  // Preserve the old hash slot before resolving lime, so unpicked accounts
  // do not reshuffle merely because the palette became smaller.
  return resolveSealDisc(LEGACY_BRIGHT_SEAL_DISCS[(hash >>> 0) % LEGACY_BRIGHT_SEAL_DISCS.length]);
}

// Pin glow treatment (Opus, 2026-12-22; Sean ruled Adopt, 2026-12-24): a friend
// medallion on the globe recedes by opaque colour, never by transparency. The
// fill is the friend's identity colour mixed 65 percent toward the app navy, the
// srgb equivalent of color-mix(in srgb, <colour> 65%, #0B1220). The renderer
// bakes this into a canvas texture, which cannot use color-mix, so the mix is
// done here per colour. No desaturation: the hue is kept, only the brightness drops.
export const DIM_NAVY = '#0B1220';
export const DIM_KEEP = 0.65;
export function dimSealColor(hex, navy = DIM_NAVY, keep = DIM_KEEP) {
  const parse = (value) => {
    const v = String(value).replace('#', '');
    return /^[0-9a-f]{6}$/i.test(v) ? [0, 2, 4].map((i) => Number.parseInt(v.slice(i, i + 2), 16)) : null;
  };
  const colour = parse(hex);
  const base = parse(navy);
  if (!colour || !base) return hex;
  return `#${colour.map((c, i) => Math.round(c * keep + base[i] * (1 - keep)).toString(16).padStart(2, '0')).join('')}`;
}
// The precomputed dimmed disc for every palette colour.
export const SEAL_DISC_DIMMED = Object.freeze(Object.fromEntries(
  Object.entries(SEAL_DISC_COLORS).map(([id, hex]) => [id, dimSealColor(hex)]),
));

// Which friend draws at full strength: the one a chip tap raised (the pill tap
// that flies the camera to it raises the same friend). Everyone else is dimmed.
export function isFocusedFriend(sealId, raisedId) {
  return raisedId != null && sealId === raisedId;
}

// WCAG 2 relative luminance and contrast ratio.
export function relativeLuminance(hex) {
  const value = String(hex).replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(value)) return 0;
  const channel = (pair) => { const n = Number.parseInt(pair, 16) / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(value.slice(0, 2)) + 0.7152 * channel(value.slice(2, 4)) + 0.0722 * channel(value.slice(4, 6));
}
export function contrastRatio(a, b) {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// Text on a seal or chip: whichever of the light and dark candidates has the
// higher contrast ratio against the background (light wins a tie). White and
// black by default; a surface may pass its own pair (the seal keeps cream).
export function contrastTextColor(background, light = '#ffffff', dark = '#000000') {
  return contrastRatio(background, dark) > contrastRatio(background, light) ? dark : light;
}
// Where white and black tie: black wins above this luminance.
export const CONTRAST_CROSSOVER = Math.sqrt(0.0525) - 0.05;
