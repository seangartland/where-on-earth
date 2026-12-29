// ---------------------------------------------------------------------------
// A prior day's Pin review (the Yesterday group on the results card opens it).
// The device keeps only the current day's rounds (GAME_KEY) and a history of
// scores without coordinates, so a past day's rounds are rebuilt from what the
// server already stores per date and answers behind its finished-date gate:
//   - the five location ids, in slot order   (GET /v1/daily/pin/canonical)
//   - the viewer's own guess for each id     (GET /v1/daily/friends, `mine`)
// Distances and scores are never supplied by the server; they are recomputed
// here with the same scoring revealGuess uses, so a rebuilt round reads exactly
// as it did the day it was played. The result has the shape the review reads
// from the live Daily ({ date, ids, results, selected }), so the recap code is
// shared, not forked. Pure apart from the injectable loaders (no DOM).
// ---------------------------------------------------------------------------
import { displayedKm } from '../core/format.js';
import { distanceScore, scoreGuess, scoringDistanceKm } from './scoring.js';

const finite = (value) => Number.isFinite(Number(value)) && value !== null;

// One rebuilt round, shaped like the entry revealGuess stores in daily.results.
// `date` is the day's own date, so the rebuild scores under the rules that
// governed the day it was played.
export function pastPinRound(guess, answer, date) {
  const kmExact = scoringDistanceKm(guess, answer);
  return {
    guess: { lat: Number(guess.lat), lng: Number(guess.lng) },
    distance: displayedKm(kmExact),
    score: scoreGuess(kmExact, date),
    base: Math.round(distanceScore(kmExact)),
    distanceExact: kmExact,
  };
}

// Returns { date, ids, results, selected, total } or null when any of the five
// rounds cannot be rebuilt (a missing id, location or guess): a half-day is
// never shown as if it were whole.
export function buildPastPinDay({ date, ids, pins, locations }) {
  if (!date || !Array.isArray(ids) || ids.length !== 5) return null;
  const selected = ids.map((id) => (locations || []).find((item) => item.id === id));
  if (!selected.every(Boolean)) return null;
  const guesses = ids.map((id) => pins?.locations?.[id]?.mine);
  if (!guesses.every((guess) => guess && finite(guess.lat) && finite(guess.lng))) return null;
  const results = guesses.map((guess, i) => pastPinRound(guess, selected[i], date));
  return { date, ids: [...ids], results, selected, total: results.reduce((sum, result) => sum + result.score, 0) };
}

// Loads and rebuilds `date`. `deps` lets tests inject the two fetches and the
// location pool; the defaults are the same loaders the live Daily uses.
export async function loadPastPinDay(date, deps = {}) {
  try {
    const fetchIds = deps.fetchIds || (await import('../modes/pin-canonical.js')).fetchCanonicalPinIds;
    const fetchPins = deps.fetchPins || (await import('../account/friends.js')).fetchFriendPins;
    const locations = deps.locations || (await import('../core/state.js')).state.locations;
    const [ids, pins] = await Promise.all([fetchIds(date), fetchPins(date)]);
    return buildPastPinDay({ date, ids, pins, locations });
  } catch {
    return null;
  }
}
