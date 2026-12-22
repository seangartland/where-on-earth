// Pin's Daily is dealt once by the server (GET /v1/daily/pin/canonical) and the
// browser only reads it: no seeded queue, no pool walk, no fallback deal. This
// module is the DOM-free part, so node tests can drive it directly.
import { isLandmark, isPlayableLocation } from '../daily.js';

// Public like the Sketch route, so guests play the same day. A date the server
// has no row for and will not deal (a past date) answers 404, which is null here.
// `api` defaults to the account client; tests inject their own.
export async function fetchCanonicalPinIds(date, api) {
  const call = api || (await import('../account/api.js')).accountApi;
  const path = `/v1/daily/pin/canonical?${new URLSearchParams({ date })}`;
  let response;
  try { response = await call(path, { timeoutMs: 15000 }); }
  catch (error) {
    if (error?.status === 404) return null;
    response = await call(path, { timeoutMs: 15000 }); // one retry: this request gates the day
  }
  const ids = response?.locationIds;
  return Array.isArray(ids) && ids.length === 5 && ids.every((id) => typeof id === 'string') ? ids : null;
}

const blankDaily = (date, ids = []) => ({ date, ids, round: 0, results: [], complete: false });
export { blankDaily };

// Settles a day record against the dealt ids. Returns the record to play.
//  - dealt ids that match the saved record: the saved record, rounds and all.
//  - dealt ids that differ from the saved record (a stale client-side deal): a
//    fresh record on the dealt ids; the stale one is discarded, never adopted.
//  - a dealt id the pool cannot play: no game, the id named, nothing substituted.
//  - no dealt ids (unreachable or not dealt): a game already saved on this device
//    stays; otherwise no game and a reason.
export function settlePinDay(daily, date, ids, locations, failed = false) {
  if (!ids) {
    if (daily.ids.length === 5) return daily;
    return { ...blankDaily(date), unavailable: failed ? 'Pin is unavailable right now' : 'Pin has no game for this date' };
  }
  const missing = ids.filter((id) => {
    const item = locations.find((entry) => entry.id === id);
    return !isPlayableLocation(item) || isLandmark(item);
  });
  if (missing.length) return { ...blankDaily(date), unavailable: `Pin target is unavailable: ${missing.join(', ')}` };
  const settled = ids.join('\u0000') === daily.ids.join('\u0000') ? daily : blankDaily(date, ids);
  delete settled.unavailable;
  return settled;
}
