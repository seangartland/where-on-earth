export function servedRungIndex(ladder, wantedZ, saveData) {
  let index = ladder.findIndex((rung) => rung >= wantedZ);
  if (index < 0) index = ladder.length - 1;
  return saveData && index > 0 ? index - 1 : index;
}

export function insetFetchLimit(loading, normal, burst) {
  return loading ? burst : normal;
}

export const idlePrefetchAllowed = (slow) => !slow;

// Stage 1 of the zoom-speed fix (design ruling section 2) is the default
// since 2026-12-29 (Sean's phone A/B verdict: stage 1 is better, move it
// to prod). ?zoom=0 is the escape hatch back to the pre-stage-1 behaviour;
// ?zoom=2 still means on, as does no param at all.
export const zoomStage1 = (search) => new URLSearchParams(search || '').get('zoom') !== '0';

// Step 9 of the design ruling (fade trim, Astra's pick for the next step,
// Sean 2026-12-29) is opt-in only: ?zoom=3. Stage 1 stays on under it
// (zoomStage1 above is anything but ?zoom=0); ?zoom=3 adds the shorter
// tile fade where a ready parent covers the incoming window.
export const zoomStep9 = (search) => new URLSearchParams(search || '').get('zoom') === '3';

// Lowest zoom the inset ladder serves. Shared by surface.js and the pilot
// page renderer, so it lives in this leaf module: page-render.js importing
// it from surface.js would close an import cycle the deploy module
// versioner cannot settle.
export const INSET_MIN_Z = 4;
// Target tile texels per device pixel, keyed to the same pixel ratio the
// renderer actually uses (scene.js caps at 3). The old constant assumed a
// 2x cap: on a 3x phone the canvas rendered at 2x and was stretched to the
// screen, and tile picks targeted the 2x buffer, so every layer landed
// about half a level softer than the display (Sean, 2026-11-10).
export const INSET_Q = 1 / Math.min(globalThis.devicePixelRatio || 1, 3);
