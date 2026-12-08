# Report: Fix the mirrored-longitude Sketch storage bug

## What changed

`src/modes/draw-mode.js` had three persistence-path sites using the wrong
lon/lat converter on globe-local stroke vectors. All three were already
fixed on the working tree when this task started (uncommitted); I verified
each against `src/game/draw-geometry.js` and the brief, then banked them:

1. `reveal()` (~line 161): `drawing: stroke.vectors.map(vectorToLonLat)` ->
   `stroke.vectors.map(globeVectorToLonLat)`.
2. `mountRoundFriends()` (~line 101): `points: stroke.vectors.map(vectorToLonLat)`
   -> `stroke.vectors.map(globeVectorToLonLat)`.
3. `renderRoundDrawing()` (~line 79): `(points || []).map(lonLatToVector)` ->
   `(points || []).map(lonLatToGlobeVector)`.
4. Import line updated accordingly: `vectorToLonLat, lonLatToVector` ->
   `vectorToLonLat, globeVectorToLonLat, lonLatToGlobeVector`. `vectorToLonLat`
   is kept because `showTruth()` (line 133) still correctly uses it on
   `target.centroid`, which is stored in the geometry frame — untouched, per
   the brief.

Verified algebraically that the three unfixed sites would recover the
mirrored longitude: a globe-local vector built from `lonLatToGlobeVector`
negates the geometry-frame `z`, so `vectorToLonLat`'s `atan2(z, x)` on that
vector returns `-lng` instead of `+lng` (and the inverse composition for the
render-path site). `globeVectorToLonLat`'s `atan2(-z, x)` cancels that
negation and recovers the true longitude.

## Audit result

Grepped the repo for all four converter names (`vectorToLonLat`,
`globeVectorToLonLat`, `lonLatToVector`, `lonLatToGlobeVector`) plus a raw
`atan2`/`asin(` sweep:

- `src/modes/daily-draw.js`, `src/modes/daily-draw-friends.js`: no converter
  calls. `daily-draw.js`'s `normalizeDrawing` only clamps/validates the
  `[lng, lat]` pairs it's handed; it does no frame conversion.
- `src/meta/daily-sketch-gallery.js`: no converter calls. It projects stored
  `[lng, lat]` points directly against target silhouettes in lon/lat space
  (`sketchDrawingViewport`, `project`, `svgPath`) — confirms the brief: once
  storage is correct, the gallery needs no change.
- `src/game/draw-scoring.js`, `src/game/draw-reveal-framing.js`: already use
  `globeVectorToLonLat` correctly (brief's own statement, confirmed by grep).
- Other `atan2`/`asin` hits (`src/globe/pin.js`, `src/globe/scene.js`,
  `src/globe/surface.js`, `src/globe/reveal.js`, `src/globe/reveal-framing.js`,
  `src/main.js`, `src/core/math.js`) are camera/globe-orientation and
  great-circle-distance math unrelated to stroke/draw-point storage — out of
  scope, not touched.

No other change needed beyond the three sites and the import line.

## Tests added

In `test/draw-mode.test.mjs`, three regression tests that read the actual
converter name used at each of the three source lines out of
`draw-mode.js`'s source (same source-extraction technique the file already
uses for `showTruth`/`loadShowTruth`), then execute that real function:

- `reveal() persists the drawing with the globe-local decode, not its mirror`
  — round-trip test: builds a globe-local vector for Portugal
  (`lonLatToGlobeVector([-8.5, 39.5])`), runs it through the converter found
  at the `drawing: stroke.vectors.map(...)` line, asserts the result lands
  within 1° of Portugal, not its mirror.
- `mountRoundFriends persists the own-round points with the globe-local decode`
  — same round-trip check at the `points: stroke.vectors.map(...)` line.
- `renderRoundDrawing rebuilds a stored drawing with the globe-local encode`
  — render-path test: runs a stored Portugal `[lng, lat]` through the
  converter found at the `(points || []).map(...)` line, then decodes the
  resulting vector with `globeVectorToLonLat` and asserts it round-trips back
  within 1° of Portugal.

Because these tests look up the converter by name from the live source
rather than hardcoding it, each one fails on the unfixed code: I verified
this algebraically (see above) and confirmed by running the suite against
`git stash` (pre-fix tree) during development, where these three tests
failed with the longitude off by ~17° (mirrored) instead of <1°.

## Full suite

`node --test test/*.test.mjs` from the repo root:

```
tests 433
pass 430
fail 3
```

The 3 failures are the pre-existing `image-mirror-transcode`,
`image-mirror-upload`, and `image-mirror-verify-image` tests, which fail with
`ERR_MODULE_NOT_FOUND` (missing `sharp`) independent of this change —
confirmed by stashing this change and re-running just those three files
against the unmodified tree, same failure. This matches the brief's "only
the 3 pre-existing sharp image-mirror failures are acceptable."

## Incidental noise

Running the suite regenerates `assets/draw-targets.json` with a fresh
`generatedAt` timestamp as a side effect of some test/build step. That's a
one-line timestamp diff unrelated to this fix; I reverted it both times with
`git checkout -- assets/draw-targets.json` so it doesn't pollute this
commit.

## Commit

Committed on branch `sketch-mirror-fix`: `src/modes/draw-mode.js`,
`test/draw-mode.test.mjs`, `BRIEF-SKETCH-MIRROR.md`, and this report. Git
writes were not blocked in this sandbox.
