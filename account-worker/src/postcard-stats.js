// Community earn stats for postcards.
//
// Denominator ("could have earned"): the distinct accounts that submitted a
// canonical Daily round for that location (canonical_daily_rounds). The Daily
// is the only mode whose guesses the server records and recomputes, so it is
// the only place a clean per-card count exists. A card never served in a
// canonical Daily has no rows and therefore never shows percentages.
//
// Each account counts once per card, at its best (closest) guess, using the
// same displayed-rounded-distance rule the game uses for tiers
// (src/core/config.js flyoverTier): Pinpoint <= 5 km, Bullseye <= 25 km,
// postcard <= 150 km. Tiers are exclusive buckets of best guess, so they add
// up to the overall earned percent.
export const POSTCARD_STATS_FLOOR = 50;
export const PINPOINT_KM = 5;
const BULLSEYE_KM = 25;
const POSTCARD_KM = 150;

export const isPinpoint = (distance) => Math.round(distance) <= PINPOINT_KM;

// Whole percent; anything above zero but under 1% reads "<1%".
export function wholePercent(count, eligible) {
  if (!eligible || count <= 0) return '0%';
  const raw = (count * 100) / eligible;
  return raw < 1 ? '<1%' : `${Math.round(raw)}%`;
}

// One location's counts -> display stats, or null under the floor / with no earner.
export function postcardStatsFor(eligible, pinpoint, bullseye, postcard) {
  const earners = pinpoint + bullseye + postcard;
  if (eligible < POSTCARD_STATS_FLOOR || earners < 1) return null;
  return {
    percent: wholePercent(earners, eligible),
    tiers: {
      pinpoint: wholePercent(pinpoint, eligible),
      bullseye: wholePercent(bullseye, eligible),
      near: wholePercent(postcard, eligible),
    },
  };
}

// One grouped read per profile load (no per-card scans). Only cards that clear
// the floor come back from SQL, so the payload stays small. Computed at read
// time from a single snapshot, like communityPercentages, so there is nothing
// to invalidate and no aggregation job to run.
const SQL = `SELECT location_id, COUNT(*) AS eligible,
  SUM(CASE WHEN best <= ${PINPOINT_KM} THEN 1 ELSE 0 END) AS pinpoint,
  SUM(CASE WHEN best > ${PINPOINT_KM} AND best <= ${BULLSEYE_KM} THEN 1 ELSE 0 END) AS bullseye,
  SUM(CASE WHEN best > ${BULLSEYE_KM} AND best <= ${POSTCARD_KM} THEN 1 ELSE 0 END) AS postcard
FROM (SELECT account_id, location_id, ROUND(MIN(distance_km)) AS best FROM canonical_daily_rounds GROUP BY account_id, location_id)
GROUP BY location_id HAVING COUNT(*) >= ${POSTCARD_STATS_FLOOR}`;

export async function postcardStats(env) {
  const rows = (await env.DB.prepare(SQL).all()).results || [];
  const out = {};
  for (const row of rows) {
    const stats = postcardStatsFor(Number(row.eligible), Number(row.pinpoint), Number(row.bullseye), Number(row.postcard));
    if (stats) out[row.location_id] = stats;
  }
  return out;
}
