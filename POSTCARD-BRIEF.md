# Build brief: extent postcards Phase 1, twelve finished cards in the Passport (2026-12-05)

Base: current prod main, branch extent-postcards-p1. Commit here, do NOT push or deploy. Zero em dashes.

## Authority

Sean approved all three design leans on 2026-12-05: (1) Phase 1 ships Passport-only for twelve polygon extents behind the extent-postcard feature flag; (2) Phase 3 gets a dedicated Extents pack rather than adding extents to city packs; (3) the fallback type label is "Extent" until a semantic type field is complete. The design is ~/workspace/map-game/woe-extent-postcard-design/DESIGN.md (read it in full from that path; it is the spec, including asset sizes, quality settings, card geometry, the twelve-extent selection criteria, and the manifest format). A real sample already exists at ~/workspace/map-game/woe-extent-postcard-mockups/sample-sahara.png.

## Scope

Build exactly Phase 1 as designed: the build-time renderer producing the WebP card and thumbnail assets from s2gm2025 tiles for the twelve extents the design selects, the versioned manifest, and the Passport detail and collection-grid variants wired behind the extent-postcard feature flag. No new earning route; already earned qualifying extent visits gain the visual treatment, per the design. Nothing outside the Passport changes. City postcards are untouched.

Probe tile coverage with curl and an Origin header (urllib gets 403 from the tile host; see the design notes). If one of the twelve extents cannot be rendered from available tiles, substitute the next extent meeting the design's variety criteria and record the substitution in the report.

## Acceptance

Sean opens the Passport on his phone and sees twelve real satellite-shape postcards, correct silhouettes in the grid, legible at phone size. Total asset weight within the design's budget. Full suite node --test "test/*.mjs" passes with new tests for the manifest and the flag wiring. Grep for conflict markers; node --check changed JS.

Report (REPORT-POSTCARD.md): the twelve extents rendered (ids and names), any substitution with reason, asset sizes (per card, total), flag name and how Sean enables it, suite counts, and screenshots or rendered samples of at least three cards saved in the workdir for review.
