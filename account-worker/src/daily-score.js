const EARTH_RADIUS_KM = 6371.0088;

export function distanceKm(guess, answer) {
  const radians = Math.PI / 180;
  const p1 = guess.lat * radians;
  const p2 = answer.lat * radians;
  const dp = (answer.lat - guess.lat) * radians;
  const dl = (answer.lng - guess.lng) * radians;
  const h = Math.sin(dp / 2) ** 2
    + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

// Daily rounds dated before this day keep the old award (the full 1,000 for
// any bullseye); from this date only a pinpoint earns the full 1,000.
// Mirrors PINPOINT_AWARD_FROM in the client's src/game/scoring.js.
const PINPOINT_AWARD_FROM = '2026-12-30';

export function scoreForDistance(km, dailyDate) {
  // Judged by the displayed distance, like isBullseye below and the client.
  // Before 2026-12-30 a guess the player saw as 25 km earned the full 1,000
  // (Sean, 2026-12-23); from 2026-12-30 only a pinpoint, a guess the player
  // sees as 5 km or under, does (Sean, 2026-12-29).
  const shown = Math.round(km);
  if (typeof dailyDate === 'string' && dailyDate < PINPOINT_AWARD_FROM) {
    if (shown <= 25) return 1000;
  } else if (shown <= 5) return 1000;
  return Math.round(1000 * Math.exp(-((km / 3500) ** 1.13)));
}

export function scoreGuess(guess, answer, dailyDate) {
  const distance = distanceKm(guess, answer);
  return { distance, score: scoreForDistance(distance, dailyDate) };
}

// Distance-only, matching the player's visible award (no score condition).
// Verified in the save path: canonical_daily_rounds.distance_km is the
// server's own exact recomputed distance (submitGuess in friends.js calls
// scoreGuess(input.guess, answer) and stores canonical.distance), not the
// client's rounded display value, so the helpers round internally to match
// what the player sees.
export const isBullseye = (distance) => Math.round(distance) <= 25;
export const isPostcard = (distance) => Math.round(distance) <= 150;
