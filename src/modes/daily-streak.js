// The shared Daily streak writer (Sean, 2026-12-06). Pin and Sketch both
// finish through here so one local streak record serves both games.
// Lives outside daily-game.js so daily-draw.js can use it without an
// import cycle through daily-game.js.
import { STREAK_KEY } from '../core/config.js';
import { localYesterday } from '../core/format.js';
import { readJSON, writeJSON } from '../core/storage.js';

// A session's captured start date is passed in so finishing after
// midnight credits the right day.
export function finishStreakForDate(date) {
  const existing = readJSON(STREAK_KEY);
  if (existing && existing.last === date) return existing.count || 1;
  const yesterday = localYesterday(new Date(`${date}T12:00:00`));
  const count = existing && existing.last === yesterday ? (existing.count || 0) + 1 : 1;
  writeJSON(STREAK_KEY, { last: date, count });
  return count;
}

// The streak line shared by the home screen, the Pin Daily, and the Sketch
// results header.
export function streakText() {
  const streak = readJSON(STREAK_KEY);
  const count = streak && Number(streak.count) ? streak.count : 0;
  return count ? `${count} day streak` : '';
}
