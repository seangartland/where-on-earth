// Playability rules for the game pools. Pin's Daily itself is no longer computed in
// the browser: the server deals each date once (account-worker/src/daily.js) and
// src/modes/daily-game.js reads the dealt day. Plain ES module, no DOM access.
export const LANDMARK_TERMS = [
  'temple', 'cathedral', 'church', 'mosque', 'palace', 'castle', 'museum',
  'tower', 'bridge', 'statue', 'monument', 'ruins', 'abbey', 'shrine',
  'fort', 'citadel', 'basilica', 'chapel', 'synagogue', 'pagoda',
  'house of', 'hall of', 'tomb of',
];

// Keep placeholder art in the passport, but never use it for a game target.
// This is intentionally based on the image URL so a real replacement image
// automatically restores the location to every mode.
export function isPlayableLocation(item) {
  if (typeof item?.image !== 'string' || item.image.length === 0 || item.image.includes('No_image_available')) return false;
  // Antarctica is quarantined: the map projection breaks near the pole
  // (pin drops and zoom/swipe become buggy), so these are excluded from play.
  const lat = Number(item?.lat);
  if (Number.isFinite(lat) && lat < -60) return false;
  if (typeof item?.country === 'string' && item.country.toLowerCase().includes('antarctica')) return false;
  return true;
}

// Entries in the landmarks file carry a `kind` (landmark, area, settlement)
// and are excluded from launch game modes. Cities carry no kind, so they fall
// through to the older `category` field (or the name check when it is missing).
export function isLaunchExcluded(item) {
  if (item?.kind) return item.kind !== 'city';
  const cat = item?.category;
  // Fall back to name matching for items missing the category field
  if (!cat) {
    const name = typeof item?.short === 'string' ? item.short.toLowerCase() : '';
    return LANDMARK_TERMS.some((term) => name.includes(term));
  }
  return cat !== 'city';
}

// Legacy alias
export function isLandmark(item) {
  return isLaunchExcluded(item);
}
