// The one loading skeleton (Sean, 2026-12-11). The profile and Customize
// loaders came first (profile-loader-shimmer in game.css); every surface
// that fills in async now paints this immediately, before any await, so a
// page is never blank while its data is on the wire. Shapes only: 'rows'
// for lists and stats, 'cards' for galleries, 'badges' for seal grids.
// Colours come from the --mail-* tokens in game.css, so paper pages get
// paper tones and dark panels keep their own.
// 'identity' and 'stats' are shape-true (PP1/PP3 in
// REPORT-POSTGAME-LOADING.md): the ghost has the real component's own
// geometry, so the swap to real content is a content change, not a layout
// change. 'identity' is the identity card plus its XP bar; 'stats' is the
// 7-cell stat grid. 'badges' cells carry a name bar under the medal, like
// the Achievements grid they stand in for.
const SHAPES = { rows: 4, cards: 3, badges: 9, stats: 7 };

export function loadingSkeletonHtml(label, shape = 'rows') {
  if (shape === 'identity') {
    return `<div class="loading-skeleton is-identity" aria-live="polite"><p class="loading-skeleton-copy">Loading ${label}…</p><div class="loading-skeleton-identity" aria-hidden="true"><div class="sk-id-card"><i class="sk-avatar"></i><div class="sk-id-lines"><i class="sk-line-level"></i><i class="sk-line-name"></i><i class="sk-line-title"></i></div><i class="sk-id-pill"></i></div><div class="sk-xp"><i class="sk-xp-top"></i><i class="sk-xp-track"></i></div></div></div>`;
  }
  if (shape === 'stats') {
    return `<div class="loading-skeleton is-stats" aria-live="polite"><p class="loading-skeleton-copy">Loading ${label}…</p><div class="loading-skeleton-stats" aria-hidden="true">${'<span><i class="sk-stat-value"></i><i class="sk-stat-label"></i></span>'.repeat(SHAPES.stats)}</div></div>`;
  }
  const name = SHAPES[shape] ? shape : 'rows';
  const cells = name === 'badges'
    ? '<span class="sk-badge"><i class="sk-badge-medal"></i><i class="sk-badge-name"></i></span>'.repeat(SHAPES.badges)
    : '<i></i>'.repeat(SHAPES[name]);
  return `<div class="loading-skeleton is-${name}" aria-live="polite"><p class="loading-skeleton-copy">Loading ${label}…</p><div class="loading-skeleton-shapes" aria-hidden="true">${cells}</div></div>`;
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
