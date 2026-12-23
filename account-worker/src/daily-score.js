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

export function scoreForDistance(km) {
  // Judged by the displayed distance, like isBullseye below and the client:
  // a guess the player sees as 25 km is a bullseye (Sean, 2026-12-23).
  if (Math.round(km) <= 25) return 1000;
  return Math.round(1000 * Math.exp(-((km / 3500) ** 1.13)));
}

export function scoreGuess(guess, answer) {
  const distance = distanceKm(guess, answer);
  return { distance, score: scoreForDistance(distance) };
}

// Distance-only, matching the player's visible award (no score condition).
// Verified in the save path: canonical_daily_rounds.distance_km is the
// server's own exact recomputed distance (submitGuess in friends.js calls
// scoreGuess(input.guess, answer) and stores canonical.distance), not the
// client's rounded display value, so the helpers round internally to match
// what the player sees.
export const isBullseye = (distance) => Math.round(distance) <= 25;
export const isPostcard = (distance) => Math.round(distance) <= 150;
