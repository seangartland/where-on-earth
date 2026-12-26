// Shared registry for Sketch progression awards (Sean, 2026-12-06).
// daily-draw.js records the award the worker returns on session save;
// draw-mode.js reads it to show XP on the results screen. Kept in its own
// module so the two modes never import each other for this.
//
// The worker returns an award once, so it is also persisted per date, the same
// way Pin's is (woe-progression-award-v1 in account/friends.js): a reload,
// relaunch or second look at a finished day still shows "+N XP" (K4).
const awards = new Map();
export const SKETCH_AWARD_KEY = 'woe-sketch-award-v1';

export function recordSketchProgressionAward(date, award) {
  if (!date || !award) return;
  awards.set(date, award);
  try { localStorage.setItem(SKETCH_AWARD_KEY, JSON.stringify({ date, award })); } catch { /* best effort */ }
}

export function sketchProgressionAwardFor(date) {
  const live = awards.get(date);
  if (live) return live;
  try {
    const stored = JSON.parse(localStorage.getItem(SKETCH_AWARD_KEY) || 'null');
    if (stored && stored.date === date && stored.award) return stored.award;
  } catch { /* best effort */ }
  return null;
}
