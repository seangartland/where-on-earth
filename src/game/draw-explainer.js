export const DRAW_EXPLAINER_SEEN_KEY = 'where-on-earth-draw-explainer-seen-v1';
// The optional unscored practice shape offered from the Daily's card. Italy is
// quarantined in the pool, so India stands in when Texas is in today's deal.
export const PRACTICE_TARGET_ID = 'state:texas';
export const PRACTICE_FALLBACK_ID = 'country:India';

export function shouldShowDrawExplainer(storage = localStorage) {
  try { return storage.getItem(DRAW_EXPLAINER_SEEN_KEY) === null; } catch { return false; }
}

// The Daily shows the card once: on a device with no Daily Sketch history,
// before any round of the session exists, and only while the flag is unset.
// `firstDaily` is decided by daily-draw (hasLocalDailyDrawHistory).
export function shouldShowDailyExplainer({ firstDaily = false, rounds = 0 } = {}, storage = localStorage) {
  return Boolean(firstDaily) && rounds === 0 && shouldShowDrawExplainer(storage);
}

export function practiceTarget(pool = [], dealt = []) {
  const dealtIds = new Set(dealt.map((target) => target?.id));
  const id = dealtIds.has(PRACTICE_TARGET_ID) ? PRACTICE_FALLBACK_ID : PRACTICE_TARGET_ID;
  return pool.find((target) => target?.id === id) || null;
}
