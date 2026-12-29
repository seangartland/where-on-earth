// ---------------------------------------------------------------------------
// Friends on the Daily: the numbers shown for a friend's pin. Every distance
// and score is recomputed here from the friend's guess and the answer, with
// the same scoring the local reveal uses; the server never supplies either.
// Pure (no DOM, no globe), so node tests can check it directly.
// ---------------------------------------------------------------------------
import { formatKm, displayedKm } from '../core/format.js';
import { isScoringBullseye, scoreGuess, scoringDistanceKm } from './scoring.js';

export const STRIP_CHIPS = 3; // chips before the "+N" overflow

export function friendInitial(name) {
  const first = String(name || '').trim().match(/^./u)?.[0] || '?';
  return first.toLocaleUpperCase();
}

// One row per friend, nearest first. km and score round the exact distance
// the same way revealGuess does for the player's own pin. `date` is the
// Daily's date, passed through to scoreGuess so a past day re-scores under
// the rules that governed it.
export function friendRows(friends, answer, date) {
  return (friends || [])
    .filter((friend) => Number.isFinite(friend?.guess?.lat) && Number.isFinite(friend?.guess?.lng))
    .map((friend) => {
      const kmExact = scoringDistanceKm(friend.guess, answer);
      return {
        friendId: friend.friendId,
        name: friend.displayName || 'Friend',
        handle: typeof friend.handle === 'string' && friend.handle ? friend.handle : '', // shown on tap only
        initial: friendInitial(friend.displayName),
        seal: friend.seal,
        guess: friend.guess,
        kmExact,
        distance: formatKm(displayedKm(kmExact)),
        score: scoreGuess(kmExact, date),
        bullseye: isScoringBullseye(kmExact), // earns the ring badge on the friend's medallion
      };
    })
    .sort((a, b) => a.kmExact - b.kmExact);
}

// One row per friend who played the date, best total first. Scores are the
// same per-round recomputation friendRows does, summed across the rounds the
// friend has a stored guess for. rounds: [{ locationId, answer }].
export function friendTotals(pins, rounds, date) {
  const byFriend = new Map();
  for (const round of rounds || []) {
    const friends = pins?.locations?.[round.locationId]?.friends || [];
    for (const row of friendRows(friends, round.answer, date)) {
      const entry = byFriend.get(row.friendId) || { friendId: row.friendId, name: row.name, initial: row.initial, seal: row.seal, total: 0, rounds: 0 };
      entry.total += row.score;
      entry.rounds += 1;
      byFriend.set(row.friendId, entry);
    }
  }
  return [...byFriend.values()].sort((a, b) => b.total - a.total);
}

// The results leaderboard: the player ranked by total alongside friends,
// best first, with competition ranks (ties share the better number:
// 1, 2, 2, 4). The player used to be pinned first regardless of score;
// Sean ruled 2026-11-09 that the board must rank honestly.
export function rankLeaderboard(youTotal, totals) {
  const entries = [
    { you: true, name: 'You', initial: friendInitial('You'), total: youTotal },
    ...(totals || []).map((f) => ({ you: false, friendId: f.friendId, name: f.name, initial: f.initial, seal: f.seal, total: f.total })),
  ].sort((a, b) => b.total - a.total);
  let rank = 0;
  let prev = null;
  return entries.map((entry, i) => {
    if (entry.total !== prev) { rank = i + 1; prev = entry.total; }
    return { ...entry, rank };
  });
}

// "1st", "2nd", "3rd", "4th", "11th", "21st".
export function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
}

// The results meta line's rank: "4th of 4", or "last of 4" when the player is
// last outright. Empty when nobody else played (a rank of one is no rank).
export function rankText(rank, count) {
  if (!(count > 1) || !(rank >= 1)) return '';
  return rank === count ? `last of ${count}` : `${ordinal(rank)} of ${count}`;
}

export function chipText(row) {
  return `${row.name} ${row.distance}`;
}

// Tap-to-see: the handle appears only here (reveal and recap), never at rest.
// No handle in the payload (an old worker) leaves the text exactly as before.
export function popoverText(row) {
  const who = row.handle ? `${row.name} (@${row.handle})` : row.name;
  return `${who} · ${row.distance} · ${Number.isFinite(Number(row.score)) ? Number(row.score).toLocaleString() : row.score}`;
}

// The visible chips and the overflow count; expanded shows everyone.
export function stripChips(rows, expanded = false) {
  if (expanded || rows.length <= STRIP_CHIPS) return { chips: rows, more: 0 };
  return { chips: rows.slice(0, STRIP_CHIPS), more: rows.length - STRIP_CHIPS };
}

// The worker stores guesses rounded to 4 decimal places; compare at that grain.
export function sameGuess(a, b) {
  const r = (v) => Math.round(v * 10000);
  return Boolean(a && b) && r(a.lat) === r(b.lat) && r(a.lng) === r(b.lng);
}
