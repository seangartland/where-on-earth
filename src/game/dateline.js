// ---------------------------------------------------------------------------
// Friends across the dateline. Friends play the same Daily on different local
// days, so the Friends card shows two groups: today's, and the viewer's
// yesterday. One spoiler rule governs both, and the worker enforces it too:
// a friend's result for a date is shown only once the viewer has finished that
// date. Pure (no DOM, no network), so node tests can check it directly.
//
// A "day" is the worker's whole-day summary for one date and one game:
//   { date, finished, you: { total } | null, friends: [{ friendId, displayName, total }] }
// ---------------------------------------------------------------------------
import { formatShortDailyDate } from '../core/format.js';
import { ordinal } from './friend-rows.js';

// "Today - Thu, Dec 25": the relative word first, then the date in the
// viewer's own locale format. Plain hyphen, no timezone wording.
export function datelineHeader(word, dateKey) {
  return `${word} - ${formatShortDailyDate(dateKey)}`;
}

// The Yesterday group, or null. It shows only when the viewer finished
// yesterday and at least one friend has a result for it. Ranked best first with
// the viewer's own score in the same list (competition ranks: ties share the
// better number; the viewer sorts ahead of a friend on an exact tie, the same
// as the Sketch standings). Scores only: no pin chips, no flights.
export function yesterdayGroup(day) {
  if (!day || day.finished !== true || !Number.isFinite(Number(day.you?.total))) return null;
  const friends = (day.friends || []).filter((friend) => Number.isFinite(Number(friend?.total)));
  if (!friends.length) return null;
  const entries = [
    { you: true, name: 'You', total: Number(day.you.total) },
    ...friends.map((friend) => ({ you: false, friendId: friend.friendId, name: friend.displayName || 'Friend', total: Number(friend.total) })),
  ].sort((a, b) => b.total - a.total || Number(b.you) - Number(a.you));
  let rank = 0;
  let previous = null;
  return entries.map((entry, index) => {
    if (entry.total !== previous) { rank = index + 1; previous = entry.total; }
    return { ...entry, rank };
  });
}

// The Friends page line for one friend: their score on the most recent date in
// {today, yesterday} that both the viewer and that friend finished.
// `days` is ordered most recent first: [{ dateKey, day }]. Returns
// { dateKey, total, text: "Thu, Dec 25 - 18,420" } or null (no line at all).
export function friendDatelineLine(friendId, days) {
  for (const { dateKey, day } of days || []) {
    if (day?.finished !== true) continue;
    const mine = (day.friends || []).find((friend) => friend.friendId === friendId);
    if (!mine || !Number.isFinite(Number(mine.total))) continue;
    const total = Number(mine.total);
    return { dateKey, total, text: `${formatShortDailyDate(dateKey)} - ${total.toLocaleString()}` };
  }
  return null;
}

// The collapsed Yesterday line on the Pin results screen: "you 3rd · Meg won
// with 4,390" (or "you won with 4,390" when the viewer topped the day), or
// null when the group would not show. Built on yesterdayGroup, so the same
// spoiler rule applies.
export function yesterdayLine(day) {
  const rows = yesterdayGroup(day);
  if (!rows) return null;
  const winner = rows[0];
  const you = rows.find((row) => row.you);
  const score = winner.total.toLocaleString();
  return winner.you ? `you won with ${score}` : `you ${ordinal(you.rank)} \u00b7 ${winner.name} won with ${score}`;
}

// "Fri 25 Dec": the results eyebrow's date, weekday first, English short names.
export function eyebrowDate(dateKey) {
  const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(new Date(`${dateKey}T12:00:00`));
  const pick = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${pick('weekday')} ${pick('day')} ${pick('month')}`;
}
