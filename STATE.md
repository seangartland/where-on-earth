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
