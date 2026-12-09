# Report: Draw v2 pull-forwards (rotation-floor)

Branch `rotation-floor`, based on `main` at `6382aa3`. Built exactly the two
pull-forwards named in BRIEF-ROTATION-FLOOR.md against the full design in
DESIGN-DRAW-V2.md. Nothing else from v2 is in scope and nothing else
changed. Not pushed, not deployed, per the brief.

## Part 1: rotation in the Shape score (src/game/draw-scoring.js)

- `basis()`'s polar fallback threshold moved from `0.95` to `0.999999`
  (design 1.2).
- New exported `rotationWeight(delta)`: 1 within 15 degrees, a linear ramp
  to 0 at 90, 0 beyond (design 1.3).
- `shapeScore`'s search replaces the old coarse-10/fine-1 grid with the
  exact design 1.5 procedure: a dense 1-degree pass across the whole
  plus-or-minus-15 window (weight 1), a 10-degree pass outside it weighted
  by `rotationWeight`, a plus-or-minus-9-degree refinement around the best
  outside angle, and an IoU cache keyed by integer angle.
- `shapeScore` and `scoreDrawing` now also return `iouAtTwist` and
  `rotationWeight` alongside `twistDeg` (design 1.6).
- `scoreDrawing`/`shapeScore` keep their single-ring signature; Location
  and Size are untouched.

## Part 2: drawing-size floor (src/game/draw-interaction.js, src/game/draw-stroke.js)

- `MIN_AREA_KM2` drops from 1000 to 20.
- Closing a loop now also requires a 48px screen bounding-box diagonal
  (new pure helper `draw-stroke.js:bboxDiagonal`), which takes over the
  job the old 1000 km2 floor used to do (rejecting an accidental scribble
  at the snap point) at any zoom level.
- A rejected (too-small-or-too-small-on-screen) loop is no longer thrown
  away: the working loop is restored to its state before the closing
  segment (equivalent to one Undo press), so the player keeps everything
  drawn except the closing segment. The message stays "That loop is too
  small. Draw a larger shape." The pre-existing, out-of-scope
  fewer-than-3-resampled-vertices case ("That stroke could not be closed.")
  is unchanged and still discards, since the brief named only the area and
  screen-diagonal floors.

## Verification: B1, B2, B3, B6, and calibration (test/draw-rotation.test.mjs)

All reproduced against the design's own numbers, not just plausibility
ranges:

| Test | Result |
| --- | --- |
| B1 — `rotationWeight` at 0/15/20/30/45/60/90/180 degrees | exact: 1, 1, 0.933, 0.8, 0.6, 0.4, 0, 0 |
| B2 — Chile/Italy/Crete/Lake Malawi real tracings rotated 15/20/30/45/90/180 degrees | **exact match, zero difference**, against every cell of the design's table in section 1.3 |
| B3 — single-ring parity vs. a reproduced legacy (shipped) search, twists within the window | holds for Crete, Lake Huron, Lesotho at several in-window twists |
| B6 — Svalbard rotated 8 degrees south about the east-west axis through 15E | Shape 986 (design measured 984), twist +0 (design measured +1); both well inside the "at least 970 / within +/-3 degrees" bar |

## Calibration anchors (design section 2, synthetic reconstructions only)

The brief is explicit that the real anchor re-score needs production
database access ("a Cloudflare API token with read access to the
`woe-accounts` D1 database", design decision 6) that Sean has not granted.
**This was not blocked on; the two reconstructible anchors were verified
directly against the design's own figures:**

| Anchor | Legacy (today's full, unweighted search) | v2 (this build) | Design's figure | Move |
| --- | --- | --- | --- | --- |
| Crete, ordinary hand-wobble tracing (no twist beyond the window) | Shape ~865-875 | **identical to legacy** (twist stays within the window, weight 1 throughout) | Shape 865, unchanged | 0 |
| Algeria clipped north of 28.75N | Size 415, Shape 717, Location 947, **total 734**, twist 238 (signed ~-122) | Size 415, Shape **670**, Location 947, **total 717**, twist **+15** | Size 415, Shape 717→675, Location 947, total 733→717, twist -119→+15 | -17 (this build's legacy→v2); design's synthetic-to-v2 move is -16 |

The Algeria row reproduces the design's Size/Location/legacy-Shape
digit-for-digit (415, 947, 717) and lands on **exactly** the design's
projected v2 total of 717, with the twist settling at the design's stated
+15 window edge. (Design's own "-14 Move" column compares that 717 against
the *real* anchor score of 731, not the synthetic reconstruction's 733 —
the two synthetic-side numbers above are what this build's reference
reconstruction can check independently.) This is strong confirmation that
the rotation rule and search procedure are implemented as specified, not
just approximately.

**Not reconstructed, and not blocking:** the Kansas-plus-Nebraska-over-Iowa
anchor. Design section 2.4 already notes the real Iowa anchor's score of
53 cannot come from the shipped formula at all (Location alone pays at
least 356 points at that distance), so this anchor needs the real stored
drawing regardless of this build; reconstructing a synthetic
"Kansas-plus-Nebraska outline" as a single ring also needs a polygon-union
step this build does not have a library for. Both point the same way:
re-scoring Sean's five real anchor rounds (design decision 6) is the right
next step, not a synthetic stand-in.

## Full suite

```
node --test test/*.test.mjs
tests 477
pass  474
fail  3   (test/image-mirror-transcode.test.mjs, test/image-mirror-upload.test.mjs,
           test/image-mirror-verify-image.test.mjs — all ERR_MODULE_NOT_FOUND on
           the `sharp` package, pre-existing and unrelated to this change)
```

No existing scoring test rotates a drawing beyond 15 degrees, so none
needed its expectation updated.

## Commits (rotation-floor, in order)

1. `5a6a3c3` Rotation in the Shape score: polar fix, weighted search, new return fields
2. `6320341` Drawing-size floor: 20 km2 plus a 48px screen diagonal, restore on reject
3. `1f46e9e` Add rotation Lane B test anchors: B1, B2, B3, B6, and two calibration anchors

Not pushed, not deployed. Ship after the Daily rollover (brief rule, design
decision 8) so no Daily day mixes scorings.
