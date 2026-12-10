export const DRAW_INK_KEY = 'woe-draw-ink';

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
  const saved = inkById.get(loadout?.outlineId);
  if (saved) return saved;
  try {
    const mirrored = inkById.get(localStorage.getItem(DRAW_INK_KEY));
    if (mirrored) return mirrored;
  } catch { /* storage unavailable */ }
  return inkById.get('ink-pink');
}

export function friendDrawInkColor(friend) {
  return inkById.get(friend?.outlineId) || null;
}

export function syncDrawInk(loadout) {
  if (!inkById.has(loadout?.outlineId)) return;
  try { localStorage.setItem(DRAW_INK_KEY, loadout.outlineId); } catch { /* storage unavailable */ }
}

export function isOutlineOwned(id, level, earnedAchievementIds) {
  return ['ink-pink', 'ink-orange', 'ink-gold'].includes(id)
    || (id === 'ink-blue' && level >= 5)
    || (id === 'ink-violet' && level >= 10)
    || (id === 'ink-lime' && earnedAchievementIds?.has('sharp-eye'))
    || (id === 'ink-red' && earnedAchievementIds?.has('around-the-world'));
}
