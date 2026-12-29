// ---------------------------------------------------------------------------
// Round scoring shared by the local modes (refactor Phase 5): distance to
// points. Every round scores out of 1,000; there are no weighted rounds.
// The frozen difficulty scorer is separate
// and untouched; great-circle distance is core/math.js distanceKm.
// ---------------------------------------------------------------------------
import { distanceKm } from '../core/math.js';
import { displayedKm } from '../core/format.js';
import { PINPOINT_KM } from '../core/config.js';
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

// The scoring bullseye: the bullseye construct. The pin reveal's bullseye
// treatment and the friend medallion ring badge ask this check; it has no
// radius of its own. It judges the displayed km (core/format.js displayedKm),
// so a guess the player sees as 25 km is a bullseye.
export const SCORING_BULLSEYE_KM = 25;
export function isScoringBullseye(km) {
  return displayedKm(km) <= SCORING_BULLSEYE_KM;
}

// The pinpoint: the one check that awards the full 1,000 (Sean, 2026-12-29).
// It is the flyover tier's pinpoint test (core/config.js PINPOINT_KM), judged
// on the displayed km, so a guess the player sees as 5 km earns it; in exact
// terms the boundary is 5.5 km, since 5.49 km displays as 5.
export function isScoringPinpoint(km) {
  return displayedKm(km) <= PINPOINT_KM;
}

// Daily rounds dated before this day keep the old award (the full 1,000 for
// any bullseye); from this date only a pinpoint earns the full 1,000. The
// gate keeps a stored day's numbers fixed when the day is re-scored for
// display. Non-Daily scoring passes no date and always uses the pinpoint
// award.
export const PINPOINT_AWARD_FROM = '2026-12-30';

export function scoreGuess(km, dailyDate) {
  if (typeof dailyDate === 'string' && dailyDate < PINPOINT_AWARD_FROM) {
    if (isScoringBullseye(km)) return 1000;
    return Math.round(distanceScore(km));
  }
  if (isScoringPinpoint(km)) return 1000;
  return Math.round(distanceScore(km));
}
