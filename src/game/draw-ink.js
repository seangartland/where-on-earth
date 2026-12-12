import { SEAL_DISCS, sealDiscColor } from '../account/avatar.js';

export const DRAW_INK_KEY = 'woe-draw-seal-disc';

export const DRAW_INKS = Object.freeze([
  ['ink-pink', 'Pink', '#FF4D8D'],
  ['ink-orange', 'Orange', '#FF8A3D'],
  ['ink-gold', 'Gold', '#FFC93D'],
  ['ink-blue', 'Blue', '#3D7BFF'],
  ['ink-violet', 'Violet', '#9D6BFF'],
  ['ink-lime', 'Lime', '#8CE83D'],
  ['ink-red', 'Red', '#FF3B30'],
]);

const inkById = new Map(DRAW_INKS.map(([id, , color]) => [id, color]));

export function drawInkColor(loadout) {
  if (loadout?.avatar?.disc || loadout?.seal?.disc || loadout?.disc) return sealDiscColor(loadout.avatar || loadout.seal || loadout);
  try {
    const mirrored = SEAL_DISCS[localStorage.getItem(DRAW_INK_KEY)];
    if (mirrored) return mirrored;
  } catch { /* storage unavailable */ }
  return SEAL_DISCS.navy;
}

export function friendDrawInkColor(friend) {
  return friend?.seal?.disc || friend?.loadout?.avatar?.disc || friend?.avatar?.disc ? sealDiscColor(friend.seal || friend.loadout?.avatar || friend.avatar) : null;
}

export function syncDrawInk(loadout) {
  const disc = loadout?.avatar?.disc;
  if (!SEAL_DISCS[disc]) return;
  try { localStorage.setItem(DRAW_INK_KEY, disc); } catch { /* storage unavailable */ }
}

export function isOutlineOwned(id, level, earnedAchievementIds) {
  return ['ink-pink', 'ink-orange', 'ink-gold'].includes(id)
    || (id === 'ink-blue' && level >= 5)
    || (id === 'ink-violet' && level >= 10)
    || (id === 'ink-lime' && earnedAchievementIds?.has('sharp-eye'))
    || (id === 'ink-red' && earnedAchievementIds?.has('around-the-world'));
}
