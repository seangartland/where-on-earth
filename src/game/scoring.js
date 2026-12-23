// ---------------------------------------------------------------------------
// Round scoring shared by the local modes (refactor Phase 5): distance to
// points. Every round scores out of 1,000; there are no weighted rounds.
// The frozen difficulty scorer is separate
// and untouched; great-circle distance is core/math.js distanceKm.
// ---------------------------------------------------------------------------
import { distanceKm } from '../core/math.js';
import { displayedKm } from '../core/format.js';
import { nearestExtentPoint } from './extents.js';

export function scoringDistanceKm(guess, target) {
  const extentNear = nearestExtentPoint(target, guess);
  if (extentNear) return extentNear.km;
  const pinDistanceKm = distanceKm(guess, target);
  if (!Object.hasOwn(target, 'extentKm') || !Number.isFinite(target.extentKm) || target.extentKm <= 0) {
    return pinDistanceKm;
  }
  return Math.max(0, pinDistanceKm - target.extentKm);
}

// Stretched-exponential: near-perfect under ~10km, matches MapTap's generous
// mid-range (~980 @ 112km, ~940 @ 301km), and decays gradually toward 0 at
// antipodal distances instead of collapsing by a few hundred km.
export function distanceScore(km) {
  return 1000 * Math.exp(-((km / 3500) ** 1.13));
}

// The scoring bullseye: the one check that awards the full 1,000. The pin
// reveal's bullseye treatment asks this same function; it has no radius of its
// own. It judges the displayed km (core/format.js displayedKm), so a guess the
// player sees as 25 km is a bullseye.
export const SCORING_BULLSEYE_KM = 25;
export function isScoringBullseye(km) {
  return displayedKm(km) <= SCORING_BULLSEYE_KM;
}

export function scoreGuess(km) {
  if (isScoringBullseye(km)) return 1000;
  return Math.round(distanceScore(km));
}
