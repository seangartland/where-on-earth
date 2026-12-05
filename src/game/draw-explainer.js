export const DRAW_EXPLAINER_SEEN_KEY = 'where-on-earth-draw-explainer-seen-v1';

export function shouldShowDrawExplainer(storage = localStorage) {
  try { return storage.getItem(DRAW_EXPLAINER_SEEN_KEY) === null; } catch { return false; }
}
