// Shared registry for Sketch progression awards (Sean, 2026-12-06).
// daily-draw.js records the award the worker returns on session save;
// draw-mode.js reads it to show XP on the results screen. Kept in its own
// module so the two modes never import each other for this.
const awards = new Map();

export function recordSketchProgressionAward(date, award) {
  if (date && award) awards.set(date, award);
}

export function sketchProgressionAwardFor(date) {
  return awards.get(date) || null;
}
