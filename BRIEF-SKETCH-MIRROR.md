# Brief: Fix the mirrored-longitude Sketch storage bug

## The bug (diagnosed, do not re-diagnose)

Sketch drawings are saved with their longitudes mirrored. A player draws
Portugal, the stored points sit over Italy. Scores were always correct,
so gameplay looked fine; only the persisted lon/lat are wrong, which is
why the Passport Sketch gallery and the results friends view show
drawings as tiny marks in wrong oceans (the gallery viewport unions the
true outline with the far-away mirrored points and both shrink).

Root cause, in src/game/draw-geometry.js terms: stroke vectors are
GLOBE-LOCAL (draw-interaction.js localHit applies the inverse globe
quaternion). The geometry module documents two converters:

- vectorToLonLat: geometry frame, atan2(z, x)
- globeVectorToLonLat: globe-local frame, atan2(-z, x), because the
  Three.js texture orientation mirrors the longitude axis

Scoring (draw-scoring.js) and reveal framing (draw-reveal-framing.js)
already use globeVectorToLonLat, correctly. The persistence path in
src/modes/draw-mode.js uses the WRONG one:

1. draw-mode.js ~line 161, in reveal(): `drawing: stroke.vectors.map(vectorToLonLat)`
   is what dailySession.onRound stores locally and posts to the worker.
2. draw-mode.js ~line 101, in mountRoundFriends(): `points: stroke.vectors.map(vectorToLonLat)`
   is the own-round drawing the friends chips render.
3. draw-mode.js ~line 79, in renderRoundDrawing(): `(points || []).map(lonLatToVector)`
   rebuilds globe vectors from stored points with the geometry-frame
   inverse; it must be lonLatToGlobeVector so a stored drawing renders
   on the right place on the globe.

## The change (only this)

- Lines 161 and 101: vectorToLonLat -> globeVectorToLonLat.
- Line 79: lonLatToVector -> lonLatToGlobeVector.
- Fix the import in draw-mode.js accordingly (keep any still-used imports;
  note line ~133 in showTruth uses vectorToLonLat on target.centroid and
  that one is CORRECT: draw-targets.json asset centroids are stored in
  the geometry frame (verified: Afghanistan centroid z is positive,
  matching geometry convention for a +67 lng target). Do not touch it.
- Audit grep for any other place stroke-derived vectors or stored draw
  points are converted (src/modes/daily-draw.js, src/modes/daily-draw-friends.js,
  src/meta/daily-sketch-gallery.js): the gallery plots stored [lng, lat]
  directly against silhouettes and needs no change once storage is right.
  Report anything else you find in the report; change nothing beyond the
  three sites without flagging it first in the report.

## Tests (ship with the change)

- A round-trip regression test: take a globe-local vector for a known
  place (build it with lonLatToGlobeVector from, say, [-8.5, 39.5] for
  Portugal), run it through the exact conversion the persistence path
  uses, and assert the stored lon/lat land within a degree of the
  original place, NOT its mirror. The test must fail on the unfixed code.
- A render-path test: stored points near Portugal fed through the
  conversion renderRoundDrawing uses must produce vectors whose
  globeVectorToLonLat round-trips back near Portugal.
- Full suite: node --test test/*.test.mjs from the repo root. Only the 3
  pre-existing sharp image-mirror failures are acceptable.

## Out of scope

- No worker changes. No data repair (the orchestrator repairs the two
  existing production rows separately after this deploys).
- No scoring, framing, or interaction changes.

## Deliverable

Working tree on branch sketch-mirror-fix with the change and tests,
plus REPORT-SKETCH-MIRROR.md: what changed, the audit result, suite
counts. Commit if the sandbox allows; if not, leave the tree ready and
say so in the report.
