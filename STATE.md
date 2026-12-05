# Draw mode build state

## Phase 1: target data

- Status: complete
- Added a deterministic pool builder using the shipped topology and extent assets.
- Drawable truth is the largest connected outer component with holes filled. Each record documents its reduction.
- Russia and Antarctica are excluded editorially. Lines, silhouettes below 25,000 km2, and caps over 80 degrees are rejected with explicit reasons.
- Generated pool and human-readable report are current.
- Verification: `node --test "test/*.mjs"`, 307 passed, 0 failed.
- Pool result: 177 eligible targets and 178 rejected records.

## Phase 2: scoring

- Status: complete
- Added a standalone draw scorer without changing point-distance scoring.
- Size uses vector spherical area. Shape uses centroid alignment, uniform area normalization, 5 degree then 1 degree twist search, and equal-area raster IoU. Location uses unaligned centroid distance.
- Total uses the confirmed Size 25, Shape 35, Location 40 weighted geometric mean and draw-specific bands.
- A 128 by 128 fallback is available if the 256 by 256 scoring pass throws.
- Tests cover known spherical areas, normalization behavior, published Italy totals, location separation, and score bands.
- Verification: `node --test "test/*.mjs"`, 311 passed, 0 failed.

## Phase 3: interaction

- Status: complete
- Added position-then-draw controls over the existing globe with rotation and zoom gated during ink input.
- Pointer rays are stored in globe-local unit vectors, sampled by screen or angular travel, then resampled at about 25 km.
- Added live close preview, 24 px snap-close, minimum point and 1,000 km2 validation, visible largest-face crossing repair, three-stroke Undo, Clear, and Submit.
- Added a soft elapsed timer that appears after 20 seconds.
- Verification: `node --test "test/*.mjs"`, 313 passed, 0 failed.

## Phase 4: mode wiring and reveal

- Status: complete
- Added Draw the Shape to Practice with five name-only rounds, preferring three countries and two extents.
- Session selection prevents repeated known countries and rejects near-identical area and cap signatures.
- Reveal keeps the camera fixed for the first beat, fills the player shape magenta, and uses the existing cyan country or extent outline renderer for truth.
- Added total and component feedback, press-and-hold aligned comparison labeling, local bests, and locally persisted raw unit-vector attempts.
- Draw remains isolated from Daily, postcards, Passport, and remote account data.
- Verification: `node --test "test/*.mjs"`, 314 passed, 0 failed.

## Recorded deviations

- The target cap uses the precomputed silhouette centroid and farthest vertex, a conservative enclosing cap, rather than solving the exact minimum spherical cap. No generated target exceeded 80 degrees under this test.
- Shape masks use center sampling at 256 by 256. The specified 4 by 4 edge supersampling and Web Worker performance path are not present. A 128 by 128 fallback exists for scoring errors, not a measured 100 ms timeout.
- The globe reveal uses the existing animated cyan outline and the translucent magenta player fill. It does not add a separate light cyan truth fill, so overlap is conveyed by the cyan edge over magenta rather than a neutral filled intersection.
- Press and hold clearly switches the comparison state and label, but does not redraw the normalized scoring mask as a separate aligned polygon.
- Automated interaction smoke coverage uses the design's geometry and 12-target concepts. Physical iOS and Android phone verification was not available in this workspace.
