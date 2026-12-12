// The one seal disc palette (Sean, 2026-12-10: one colour per player, the
// seal colour, serving the seal, the sketch line, chips and friends lists).
// Pure data and math, no DOM: the client imports it through avatar.js and
// the account worker imports it directly (account-worker/src/progression.js).
export const SEAL_DISC_COLORS = Object.freeze({
  navy: '#1e4e9c', burgundy: '#7a2230', forest: '#1f4d3a', charcoal: '#2b2f36',
  pink: '#FF4D8D', orange: '#FF8A3D', gold: '#FFC93D', blue: '#3D7BFF',
  violet: '#9D6BFF', lime: '#8CE83D', red: '#FF3B30', cyan: '#22C7D6',
});
export const SEAL_DISC_IDS = Object.freeze(Object.keys(SEAL_DISC_COLORS));
// Bright discs read as a sketch line on the dark globe. Accounts that never
// picked a disc get one of these, never one of the four dark originals.
export const BRIGHT_SEAL_DISCS = Object.freeze(['pink', 'orange', 'gold', 'blue', 'violet', 'lime', 'red', 'cyan']);
// The retired Customize ink option, read only to migrate a player's pick.
export const LEGACY_INK_DISCS = Object.freeze({ 'ink-pink': 'pink', 'ink-orange': 'orange', 'ink-gold': 'gold', 'ink-blue': 'blue', 'ink-violet': 'violet', 'ink-lime': 'lime', 'ink-red': 'red' });

// Stable and distinct per account (FNV-1a), so friends who never picked
// a disc are spread over the bright discs instead of all being pink.
export function stableSealDisc(accountId) {
  let hash = 2166136261;
  for (const char of String(accountId)) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return BRIGHT_SEAL_DISCS[(hash >>> 0) % BRIGHT_SEAL_DISCS.length];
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
