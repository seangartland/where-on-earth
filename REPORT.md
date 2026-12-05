# Draw the Shape MVP report

Completed on the local `draw-mode` branch. Nothing was pushed to origin.

## Phase 1: target data

Commit `da8ef1c` adds a rerunnable pool builder, generated client asset, shared spherical geometry, and a human-readable pool report. The builder reads the shipped country topology and extents directly, so later GMBA polygons can be included by rerunning it.

Multipart records use their largest connected outer component and fill holes. Each measured record documents that treatment. Rejected records retain an explicit reason.

Final pool:

- 177 eligible targets
- 144 countries
- 33 extents
- 178 rejected records
- 125 rejected below 25,000 km2
- 52 rejected because they are line geometry
- 1 explicit oversized editorial rejection, Russia
- Antarctica is not present as a source record in the shipped country key set
- 0 silhouettes failed the conservative 80 degree enclosing-cap test

Verification after the phase: 307 passed, 0 failed.

## Phase 2: scoring

Commit `eec2fe7` adds an isolated draw scorer and leaves `distanceScore` unchanged. It implements spherical area, size ratio, centroid alignment, uniform area scaling, coarse and fine twist search, equal-area raster IoU, unaligned centroid proximity, the confirmed 25/35/40 weighted geometric mean, and the four draw-specific score bands.

Tests cover known spherical areas, transform invariance, location separation, bands, and all three published Italy component examples within three points.

Verification after the phase: 311 passed, 0 failed.

## Phase 3: interaction

Commit `9b7ae1e` adds position-then-draw interaction over the existing globe. It captures ray hits as globe-local unit vectors, applies the screen and angular sampling thresholds, resamples near 25 km, previews closure, snaps within 24 CSS pixels, validates points and minimum area, repairs ordinary crossings to the largest face with a warning, and supplies three-entry Undo, Clear, Submit, and the soft timer after 20 seconds.

Verification after the phase: 313 passed, 0 failed.

## Phase 4: Practice wiring and reveal

Commit `5d13eb6` adds the Practice entry, five-round sessions, name-only clues, country and silhouette diversity checks, local bests, and raw local replay vectors. It prefers three countries and two extents. Submit preserves the first comparison view, fills the player polygon magenta, and invokes the existing animated cyan country or extent outline renderer. The sheet shows total, band, all three components, short explanations, and press-and-hold comparison labeling.

The mode does not call Daily, Passport, postcard, account, or remote persistence paths.

Verification after the phase: 314 passed, 0 failed.

## Deviations from DESIGN.md

- The target cap is a conservative centroid-centered enclosing cap, not the exact minimum spherical cap solver.
- Raster IoU uses 256 by 256 center samples. It does not yet use 4 by 4 boundary supersampling.
- Scoring is synchronous. The proposed Web Worker and measured 100 ms fallback are not implemented. The scorer retries at 128 by 128 only if the 256 pass throws.
- The reveal overlays the existing cyan animated truth edge on the magenta player fill, but does not add a separate cyan truth fill or neutral filled intersection.
- Press and hold changes to a clearly labeled aligned-comparison state, but does not render the normalized scoring mask as a second polygon.
- Physical iOS and Android interaction gates could not be exercised in this workspace. Automated tests cover resampling, crossing repair, spherical scoring, and session selection.

The first four differences keep the implementation dependency-free and within the existing renderer, but they are recorded because they differ from the production recommendations in the design.

## Files changed

- `DRAW-POOL-REPORT.md`
- `STATE.md`
- `assets/draw-targets.json`
- `build/make-draw-targets.mjs`
- `index.html`
- `src/core/state.js`
- `src/game/draw-geometry.js`
- `src/game/draw-interaction.js`
- `src/game/draw-scoring.js`
- `src/game/draw-selection.js`
- `src/game/draw-stroke.js`
- `src/game/round.js`
- `src/globe/pin.js`
- `src/main.js`
- `src/modes/draw-mode.js`
- `src/styles/game.css`
- `test/draw-interaction.test.mjs`
- `test/draw-mode.test.mjs`
- `test/draw-scoring.test.mjs`

`REPORT.md` is this final handoff document.
