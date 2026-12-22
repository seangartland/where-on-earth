// Community earn stats on postcards. The server only sends a card's stats once
// 50+ players could have earned it and at least one has (account-worker/src/
// postcard-stats.js); this module also refuses to render anything malformed,
// so a missing or partial record shows no percentages at all.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PERCENT = /^(<1|\d{1,3})%$/;

// Mar 4 '26 (two-digit year). Accepts a timestamp or Date; '' when invalid.
export function shortDate(value) {
  const date = new Date(value);
  if (value == null || !Number.isFinite(date.getTime())) return '';
  return `${MONTHS[date.getMonth()]} ${date.getDate()} '${String(date.getFullYear() % 100).padStart(2, '0')}`;
}

export function validStats(stats) {
  return !!stats && PERCENT.test(stats.percent || '') && !!stats.tiers
    && ['pinpoint', 'bullseye', 'near'].every((key) => PERCENT.test(stats.tiers[key] || ''));
}

// Card face: "12% · Mar 4 '26" (date only when known). null under the floor.
export function faceLine(stats, earnedAt) {
  if (!validStats(stats)) return null;
  const date = shortDate(earnedAt);
  return date ? `${stats.percent} · ${date}` : stats.percent;
}

// Detail view rows, in the game's tier order. null under the floor.
export function tierRows(stats) {
  if (!validStats(stats)) return null;
  return [['Pinpoint', stats.tiers.pinpoint], ['Bullseye', stats.tiers.bullseye], ['Postcard', stats.tiers.near]];
}
