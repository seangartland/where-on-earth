# Resume note for the postcard lane (2026-12-05 21:08 PT)

You are resuming extent postcards Phase 1 in this workdir. The brief is POSTCARD-BRIEF.md and the spec is DESIGN-POSTCARD.md, both in this workdir. Read them first. Zero em dashes anywhere.

State you inherit: the feature-flag wiring is written but UNCOMMITTED (src/core/config.js, src/main.js, src/meta/passport.js, src/meta/postcard-card.js, src/styles/game.css), a working renderer exists at scripts/extent-postcards/render.mjs, and 4 of the 12 cards are already rendered under assets/extent-postcards/.

Do it in this order, banking as you go:
1. Commit the current tree state as your first commit (wiring, renderer, spec copies, the 4 finished cards).
2. Render the remaining cards ONE at a time and commit after each card, so a death loses at most one card. If the Bosphorus coverage gate (98 percent opaque) blocks a card, follow the design's own fallback for thin shapes and note what you did in the report; do not sit retrying one card.
3. Finish any remaining wiring from the brief, run the full test suite, and fix what your changes broke.
4. Write REPORT-POSTCARD.md (the twelve extents, flag name and how it is enabled, total asset weight, at least three sample card paths) and commit it.
