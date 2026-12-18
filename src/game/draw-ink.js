import { SEAL_DISC_COLORS, resolveSealDisc, stableSealDisc } from '../account/seal-palette.js';
import { initialsFor } from '../account/avatar.js';

// A Sketch line is its player's seal colour (Sean, 2026-12-10: one colour per
// player). The signed-in player's seal disc and initials are mirrored here
// whenever their profile loads, so the drawing screens read them without a
// request.
export const DRAW_INK_KEY = 'woe-draw-seal';
// Signed out, or before the first profile load: pink, the line colour every
// player drew in before seal colours.
const SIGNED_OUT_DISC = 'pink';

function mirroredSeal() {
  try { return JSON.parse(localStorage.getItem(DRAW_INK_KEY)) || null; } catch { return null; }
}

export function drawInkColor() {
  return SEAL_DISC_COLORS[resolveSealDisc(mirroredSeal()?.disc, SIGNED_OUT_DISC)];
}

export function ownDrawSealInitials() {
  return mirroredSeal()?.initials || null;
}

export function hasDrawInkMirror() {
  return Boolean(SEAL_DISC_COLORS[mirroredSeal()?.disc]);
}

// A friend's line: their seal disc; a payload without one (an older worker)
// gets the same stable default the worker derives for a never-picked account.
export function friendDrawInkColor(friend) {
  const disc = friend?.seal?.disc || friend?.loadout?.avatar?.disc;
  if (disc) return SEAL_DISC_COLORS[resolveSealDisc(disc)];
  return friend?.friendId ? SEAL_DISC_COLORS[stableSealDisc(friend.friendId)] : null;
}

export function syncDrawInk(loadout, displayName = '') {
  const seal = loadout?.avatar;
  const disc = resolveSealDisc(seal?.disc, null);
  if (!disc) return;
  const initials = /^[A-Za-z]{1,2}$/.test(seal.initials || '') ? seal.initials.toUpperCase() : initialsFor(displayName);
  try { localStorage.setItem(DRAW_INK_KEY, JSON.stringify({ disc, initials })); } catch { /* storage unavailable */ }
}

export function clearDrawInk() {
  try { localStorage.removeItem(DRAW_INK_KEY); } catch { /* storage unavailable */ }
}
