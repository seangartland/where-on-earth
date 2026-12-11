// The one loading skeleton (Sean, 2026-12-11). The profile and Customize
// loaders came first (profile-loader-shimmer in game.css); every surface
// that fills in async now paints this immediately, before any await, so a
// page is never blank while its data is on the wire. Shapes only: 'rows'
// for lists and stats, 'cards' for galleries, 'badges' for seal grids.
// Colours come from the --mail-* tokens in game.css, so paper pages get
// paper tones and dark panels keep their own.
const SHAPES = { rows: 4, cards: 3, badges: 9 };

export function loadingSkeletonHtml(label, shape = 'rows') {
  const count = SHAPES[shape] || SHAPES.rows;
  const name = SHAPES[shape] ? shape : 'rows';
  return `<div class="loading-skeleton is-${name}" aria-live="polite"><p class="loading-skeleton-copy">Loading ${label}…</p><div class="loading-skeleton-shapes" aria-hidden="true">${'<i></i>'.repeat(count)}</div></div>`;
}

// A failed fetch replaces the skeleton with plain words, never a blank
// page and never a fake empty state.
export function loadingErrorHtml(label) {
  return `<p class="loading-error" aria-live="polite">Could not load ${label}. Close this and open it again to retry.</p>`;
}

// A count that is not known yet is a dash, never a false 0: 0 is a claim
// about the player's data, and before the fetch lands we do not know it.
export function knownCount(value) {
  return Number.isFinite(value) ? value.toLocaleString() : '-';
}
