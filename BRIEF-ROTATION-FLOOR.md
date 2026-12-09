# Brief: Draw v2 pull-forwards (Sean approved 2026-12-08)

Routing label: woe-rotation-floor. Workdir is this repo, branch
rotation-floor, based on current main. Two independent changes pulled
forward out of Draw v2 (full design: DESIGN-DRAW-V2.md in this
workdir). Nothing else from v2 is in scope: no multi-stroke input, no
target parts, no pool rebuild, no worker changes.

## Part 1: rotation in the Shape score (design section 1)

Implement exactly as designed:

- The rotation weight R(delta): 1 within 15 degrees, linear ramp to 0
  at 90 degrees, 0 beyond; Shape = max over theta of IoU(theta) *
  R(|theta|). Section 1.3 is the spec, including the worked table.
- The search procedure of section 1.5 (dense 1-degree pass inside the
  window, weighted samples outside, refinement, IoU cached by integer
  angle). This also fixes the shipped coarse-grid peak miss.
- The polar frame fix of section 1.2 (basis threshold from 0.95 to
  0.999999), with its Svalbard anchor.
- Returned fields per section 1.6 (twistDeg, iouAtTwist,
  rotationWeight flow into raw via scoreDrawing).
- Keep the single-ring signature of scoreDrawing and shapeScore; the
  ring-set work in the design's Lane B is v2 proper and out of scope.
  With one ring, sections 4.2 and 4.3 reduce to today's formulas, and
  Location and Size must stay bit-identical for untilted drawings.

Tests (from the design's Lane B anchors, rotation subset):
- B1: rotationWeight at 0, 15, 20, 30, 45, 60, 90, 180 degrees.
- B2: perfect tracings of Chile, Italy, Crete, Lake Malawi rotated on
  the sphere score the design's table values (plus or minus 2).
- B3: single-ring parity: a drawing whose best twist under the old
  full search is within 15 degrees scores Shape greater than or equal
  to the old scorer.
- B6: the Svalbard polar-frame anchor (Shape at least 970, twist
  within plus or minus 3 degrees).
- Calibration: use the synthetic anchor reconstructions of design
  section 2 (Crete 865 Shape unchanged; Algeria clipped moves about
  733 to 719; Kansas plus Nebraska over Iowa about 704 to 703). The
  real-anchor re-score needs production data access Sean has not
  granted yet; do not block on it, and say so in the report.

## Part 2: the drawing-size floor (design section 3.4)

- In src/game/draw-interaction.js, MIN_AREA_KM2 = 1000 becomes a
  minimum piece area of 20 km2, and closing a loop also requires the
  loop's screen bounding-box diagonal to be at least 48 px. Together
  these replace the 1,000 km2 floor, which today rejects accurate
  drawings of the pool's new small targets (Tahiti is 1,049 km2).
- A too-small loop is no longer thrown away: restore the working loop
  to its state before the closing segment (the design's rule), so the
  player keeps everything drawn and can extend it. Use the existing
  undo/history machinery if it fits; the message stays "That loop is
  too small. Draw a larger shape."

Tests: a closed loop of about 500 km2 (and at least 48 px) is
accepted; a loop under 20 km2 is rejected and the working loop
survives with its segments intact; a loop under 48 px on screen is
rejected the same way.

## Rules

- Full suite: node --test test/*.test.mjs stays green beyond the 3
  pre-existing sharp failures (image-mirror-*). If an existing scoring
  test rotates a drawing beyond 15 degrees, update its expectation
  with a comment pointing at DESIGN-DRAW-V2.md, per the design.
- Commit in small phases on branch rotation-floor. Write
  REPORT-ROTATION-FLOOR.md with the before/after anchor table and the
  suite counts. Do not push and do not deploy: the orchestrator ships
  this after the Daily rollover so no Daily day mixes scorings.
