# Draw v2 design: multi-stroke pieces and rotation in the Shape score

Status: complete design, 2026-12-06. Sections were written in the order 1 to 6. Every number marked measured was produced by the scripts in `analysis/` in this workdir against woe-prod-deploy at commit 7c3ed3a; estimates are labelled as estimates.

Summary: (1) Rotation: within 15 degrees of the best fit is free; beyond it Shape is multiplied by a linear ramp that reaches zero at 90 degrees, and past that the drawing is scored as drawn. (2) None of Sean's five anchors moves more than 50 points; the Algeria partial drops about 14; the Iowa anchor of 53 cannot come from the current formula and needs its source. (3) Multi-stroke: up to 8 closed, non-overlapping loops; Undo walks back segment by segment across pieces; Clear is undoable. (4) Scoring is the union of the player's loops against the union of the target's kept pieces; pieces under 3 percent of area, and small far-off territories, are dropped from targets. (5) Main pool 405 to 419, Small Extents 27 to 31, nothing removed, 51 current targets gain pieces. (6) Four lanes and ten decisions for Sean.

## 1. Rotation in Shape: mechanism and decay

Ruling implemented: orientation is part of a shape's identity. A small hand tilt is free; a larger tilt costs Shape points on a fixed ramp; past 90 degrees the rotated match earns nothing, and the drawing is scored as drawn.

### 1.1 What stays the same

Everything in `shapeScore` (src/game/draw-scoring.js) up to the rotation search is unchanged: Lambert azimuthal equal-area projection of each side about its own area centroid, recentring on the planar centroid, uniform scaling of the drawing to the target's planar area, a 96 x 96 raster, 5 percent tolerance dilation on both masks, IoU. Reflection is still never allowed.

### 1.2 Angle zero is local north

In both projections, angle 0 means "the drawing's local north lines up with the target's local north". That already holds: `basis(center)` builds the frame from the world up axis, so each side is projected with its own local north as +y. A drawing placed far from the target (another longitude or hemisphere) therefore carries no false twist from meridian convergence; each side is measured against its own north.

Two frame details the scoring lane must get right:

1. Polar fallback. Today `basis` switches its up axis to `[1, 0, 0]` when `|center.y| > 0.95` (above about 71.8 degrees latitude). Under full rotation forgiveness that was harmless. Under the new rule it is a defect: a Svalbard target (about 78 N) and a drawing whose centroid sits at 70 N would be measured in frames with unrelated zero angles, inventing a large twist. Change the threshold to `|center.y| > 0.999999` (within about 0.08 degrees of a pole). No pool target has its centroid that close to a pole. Measured: Svalbard's outline moved 8 degrees south and scored against Svalbard gets its best fit at a 163 degree twist under the legacy frame and at +1 degree with the fix (test anchor B6).
2. Handedness. With up `[0, 1, 0]`, the frame's first axis is actually west, not east (the cross product order mirrors it). Both sides share the mirror, so no reflection enters the comparison; only the sign of `twistDeg` is reversed relative to a compass reading. The rule below uses only the magnitude, so nothing changes, but the reveal or debug UI must not present the sign as clockwise or counterclockwise without negating it.

### 1.3 The scoring rule

Let `IoU(theta)` be the existing dilated raster IoU with the scaled drawing rotated by `theta` degrees. Let `delta = |theta|` folded into [0, 180]. The rotation weight is

```
R(delta) = 1                          if delta <= 15
R(delta) = 1 - (delta - 15) / 75      if 15 < delta < 90
R(delta) = 0                          if delta >= 90
```

and the new Shape is

```
Shape = max over theta of IoU(theta) * R(|theta|)
```

Because R is 0 from 90 degrees on, the maximum is always at least the best IoU inside plus or minus 15 degrees, which is "the drawing scored as drawn, with a hand-tilt allowance". The ramp from 15 to 90 degrees gives partial credit to a drawing that is the right shape at the wrong angle; it never lowers a score below the as-drawn value.

| Degrees off (delta) | R(delta) | Effect on a perfect tracing rotated by delta |
| ---: | ---: | --- |
| 0 to 15 | 1.000 | No loss |
| 20 | 0.933 | Shape x 0.933 |
| 30 | 0.800 | Shape x 0.800 |
| 45 | 0.600 | Shape x 0.600, or the as-drawn IoU if higher |
| 60 | 0.400 | as above |
| 90 | 0.000 | Scored as drawn (best IoU within plus or minus 15) |
| 180 | 0.000 | Scored as drawn |

Measured, not estimated: a perfect tracing of each target rotated on the sphere about its own centroid by delta, scored with the reference implementation (`analysis/shape-v2.mjs`, which reproduces production `shapeScore` exactly in v1 mode; max difference 0 across 24 test drawings). Displayed Shape, 0 to 1000; today every cell would be 1000.

| Target | 15 | 20 | 30 | 45 | 90 | 180 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chile | 1000 | 933 | 800 | 600 | 49 | 594 |
| Italy | 1000 | 933 | 800 | 600 | 164 | 422 |
| Crete | 1000 | 933 | 800 | 600 | 165 | 644 |
| Lake Malawi | 1000 | 933 | 800 | 600 | 129 | 831 |
| Lake Huron | 1000 | 933 | 800 | 600 | 550 | 463 |
| Algeria | 1000 | 933 | 800 | 692 | 766 | 687 |
| Iowa | 1000 | 933 | 814 | 726 | 609 | 863 |
| Sri Lanka | 1000 | 933 | 800 | 634 | 479 | 722 |
| Lesotho | 1000 | 933 | 833 | 740 | 596 | 841 |

Reading the table: long thin shapes (Chile, Italy, Crete, Lake Malawi) are punished hard when turned sideways, which is the ruling's intent. Compact shapes (Algeria, Iowa, Lesotho) lose less because they genuinely look similar at other angles; a square drawn at 90 degrees is still the same square, and the rule cannot and should not penalise that. Shapes with near two-fold symmetry (Lake Malawi, Chile) keep much of their score upside down (831, 594) for the same reason: an upside-down Lake Malawi is nearly the same lake.

### 1.4 Why plus or minus 15 and a linear ramp to 90

- Plus or minus 15 matches the competitor and costs careful players nothing. In a Monte Carlo of 60 synthetic hand tracings per target with natural tilt drawn from a normal distribution with a 5 degree standard deviation (section 2.3), total scores changed in at most 6 of 60 rounds per target and never by more than 14 points. A narrower window would start to tax ordinary hand tilt on long shapes: the synthetic Lake Malawi tracing in section 2.2 has a 2 degree baseline twist, so tilting it 15 degrees puts it at 17 and already costs 7 points of total under a 15 degree window; under a 10 degree window the same drawing would lose about 26. A wider window blunts the ruling. No anchor argues for a different number, because no anchor drawing was tilted (section 2).
- The ramp makes the cost proportional and legible: every 7.5 degrees past the window costs 10 percent of Shape. A cliff at 15 degrees would make 14 and 16 degrees differ by hundreds of points on Chile.
- Ending the ramp at 90 rather than 180: beyond a quarter turn the drawing is no longer "the shape, tilted" in any useful sense, and continuing credit would let an upside-down Italy earn 0.33 of a perfect score through the weight alone. Scoring as drawn from 90 on is the honest floor.

Cost in total points: Shape weight is 0.35, so a perfect tracing tilted 30 degrees loses 0.2 x 350 = 70 points of total; tilted 45 degrees, up to 140.

### 1.5 Search procedure (exact)

Replace the coarse and fine loop in `shapeScore` with:

1. Evaluate `IoU(theta)` for every integer theta from -15 to +15 (31 evaluations). These carry weight 1.
2. Evaluate `IoU(theta) * R(theta)` at theta = 20, 30, ..., 340 (33 evaluations, all outside the window). Take the best of these.
3. If that best weighted value is above 0, evaluate integer angles within plus or minus 9 degrees of it (18 evaluations).
4. Shape is the largest weighted value seen. Cache IoU by integer angle so repeated angles are not re-rasterised.

About 82 raster evaluations instead of today's 54; at 96 x 96 this stays well inside the reveal sequence's scoring budget. The dense in-window pass also fixes a production search miss found in this analysis: today the 10 degree coarse grid can lock onto the wrong local peak (a perfect Lake Malawi tracing rotated 15 or 45 degrees scores 831, not 1000, under the shipped search). Under v2 the in-window case is always found exactly.

### 1.6 Returned fields

`shapeScore` returns `{ score, twistDeg, iouAtTwist, rotationWeight, resolution, toleranceKm }` where `twistDeg` is the winning theta in (-180, 180], `iouAtTwist` is the unweighted IoU there and `rotationWeight` is R at that angle. `scoreDrawing` copies `twistDeg`, `iouAtTwist` and `rotationWeight` into `raw`. A reveal caption may then say "Tilted 32 degrees" when `rotationWeight < 1`; that copy is optional and out of scope for the scoring lane.

### 1.7 Rotation is a property of the whole drawing

With multiple strokes (sections 3 and 4), one theta rotates the entire union of the player's loops about the union centroid. There is no per-piece rotation. Reason: per-piece rotation would forgive a drawing in which each island is individually turned the wrong way, and it would also forgive arranging the pieces in the wrong relative directions (Maui east of the Big Island versus west of it is a rotation of the arrangement, not of a piece). Orientation of the arrangement is exactly what the ruling says is part of the identity.

## 2. Calibration anchors recomputed

### 2.1 Data limit, stated first

Sean's actual anchor drawings are not in the repo, and the production `daily_draw_sessions` table (which stores each round's drawing points) needs a Cloudflare API token that this design lane does not have. So the anchors below are recomputed in two ways, and the doc labels which is which:

- Exact reasoning: the rotation change touches only Shape. Size and Location are computed exactly as today, so `new total = old total - round(350 x (old Shape - new Shape) / 1000)`, give or take 1 point of rounding. Shape changes only when the drawing's best-fit twist under today's full search lies outside plus or minus 15 degrees.
- Synthetic reconstruction: for each anchor, a hand-drawn imitation (simplified outline, low-frequency wobble, scale error, small offset) tuned until today's scorer reproduces the anchor's total or Shape, then scored under v2. These are measured scores of synthetic drawings, not of Sean's drawings.

Before the scoring lane ships, it re-scores Sean's real stored drawings under v2 (section 6, lane B, test anchor B4). That replaces the synthetic column with real numbers.

### 2.2 The five anchors

| Anchor | Today | Synthetic drawing under today's scorer (Size, Shape, Location; best twist) | Same drawing, v2 Shape | Projected v2 total | Move |
| --- | ---: | --- | ---: | ---: | ---: |
| Crete | 946 (1000 Loc, 865 Shape, 972 Size) | Shape 865, twist +1 | 865 | 946 | 0 |
| Lake Huron | 908 | 909 total (824, 867, 999); twist +1 | 867 | 908 | 0 |
| Lake Malawi | 772 | 779 total (406, 792, 999); twist -2 | 792 | 772 | 0 |
| Algeria partial draw | 731 | Algeria clipped north of 28.75 N: 733 total (415, 717, 947); twist -119 | 675 (twist +15) | 717 | -14 |
| Iowa drawn over Kansas and Nebraska | 53 | Kansas plus Nebraska outline: 704 total (351, 744, 890); twist +168 | 741 (twist -13) | see 2.4 | -1 on the reconstruction |

Notes per anchor:

- Crete, Lake Huron, Lake Malawi: a north-up tracing has a best twist within a few degrees of zero, inside the window, so Shape is identical and the total does not move. This holds unless Sean's actual drawing was tilted more than about 15 degrees off its own best fit (table 2.3).
- Algeria partial: today's full search finds the partial drawing's best match with Algeria turned 119 degrees. That is rotation forgiveness rescuing a wrong shape, which is exactly what the ruling removes. Under v2 the best weighted match is the as-drawn orientation plus 15 degrees, Shape falls 717 to 675, total falls about 14 points. Right direction, small size.
- No anchor moves more than 50 points. None needs a defence on that ground.

### 2.3 Tilt sensitivity of the anchor shapes

If Sean's real drawing was tilted, here is what v2 does to the synthetic anchor drawing tilted by an extra t degrees (measured; today's score stays flat at every tilt because the full search forgives it).

| Extra tilt | Crete (v2 total, from 925 synthetic base) | Lake Malawi (from 779) | Lake Huron (from 909) |
| ---: | ---: | ---: | ---: |
| 0 | 925 (0) | 779 (0) | 909 (0) |
| 10 | 925 (0) | 779 (0) | 909 (0) |
| 15 | 925 (0) | 772 (-7) | 909 (0) |
| 20 | 910 (-15) | 754 (-25) | 897 (-12) |
| 25 | 890 (-35) | 736 (-43) | 877 (-32) |
| 30 | 870 (-55) | 718 (-61) | 857 (-52) |
| 40 | 830 (-95) | 682 (-97) | 818 (-91) |

Applied to the real anchors: Crete 946 would become 891 at a 30 degree tilt, Lake Malawi 772 would become 711, Lake Huron 908 would become 856. Those moves exceed 50 points and would be right: a 30 degree tilt of an elongated island or lake is visibly the wrong orientation on the reveal, and the ruling says that is a shape error.

Monte Carlo, measured: 60 synthetic tracings per target, wobble amplitude 5 to 30 percent, scale 0.85 to 1.15, natural tilt normally distributed with a 5 degree standard deviation.

| Target | Rounds whose total changed | Mean change | Worst change |
| --- | ---: | ---: | ---: |
| Crete | 0 of 60 | 0.0 | 0 |
| Lake Malawi | 6 of 60 | +1.9 | 0 |
| Lake Huron | 1 of 60 | -0.1 | -4 |
| Algeria | 2 of 60 | -0.2 | -11 |
| Iowa | 5 of 60 | -0.2 | -7 |
| Chile | 3 of 60 | -0.1 | -14 |
| Italy | 0 of 60 | 0.0 | 0 |

Lake Malawi gains on average because v2's dense 1 degree in-window search finds peaks the shipped 10 degree coarse grid misses (section 1.5).

### 2.4 The Iowa anchor of 53 cannot come from the shipped formula

Under the shipped weights, Location alone contributes `400 x proximity`. A drawing over Kansas and Nebraska has its centroid about 521 km from Iowa's, which earns proximity 0.890, or 356 points from Location alone, before any Size or Shape. Scored in full, the Kansas plus Nebraska outline earns 704. A total of 53 needs proximity at most 0.1325 even with zero Size and Shape, which needs the centroid at least about 6,500 km away. So the 53 is either from an earlier scoring version or from a different drawing than described. Under v2, rotation is not what changes that anchor; the reconstruction moves by 1 point. Listed as an open question in section 6.

## 3. Multi-stroke input model

Ruling implemented: a player may draw separate pieces as separate closed loops (islands, multipart targets). Everything the player already knows (a loop is built from one or more drags, and only finishing at the start point closes it) stays exactly as it is. The only new idea is that closing a loop no longer replaces the previous loop; it adds a piece.

### 3.1 Vocabulary

- Segment: one pointer drag (pointerdown to pointerup) or one tap. Unchanged from today.
- Working loop: the open loop being built, made of segments. At most one exists at a time. Unchanged from today (`screenPoints`, `rawVectors`, `segmentStarts`, `inProgress`).
- Piece: a closed, validated loop. New. A drawing is an ordered list of 1 to 8 pieces.

### 3.2 State (src/game/draw-interaction.js)

Replace `completed` and `history` with:

```
pieces = []        // [{ vectors, screenPoints, repaired, areaKm2, rawBeforeClose }]
undoStack = []     // [{ kind: 'segment' } | { kind: 'close' } | { kind: 'clear', snapshot }]
```

`rawBeforeClose` holds `{ rawVectors, segmentStarts }` of the working loop as it was immediately before its closing segment, so Undo can reopen it (3.5). `screenPoints` of each piece are re-derived from `vectors` by `refreshDrawPreview` whenever the globe moves, as today for the single completed loop.

### 3.3 Starting, closing, finalizing

- Starting. A pointerdown on the canvas while ink is on and no working loop exists starts a new working loop at that point. It never clears or replaces existing pieces (today it implicitly started a replacement loop). If 8 pieces already exist, the pointerdown is ignored and the message reads "That's the 8-piece limit. Undo or Clear to change a piece." A pointerdown while a working loop exists appends a segment, exactly as today.
- Closing. Unchanged trigger: a segment that ends within `SNAP_PX` (24 px) of the working loop's start point, with at least 3 screen points in the loop. On close, in order:
  1. Snap the last point to the first; run `repairLargestFace` and `resampleStroke` as today.
  2. Size check: reject if fewer than 3 resampled vertices, or spherical area under `MIN_PIECE_AREA_KM2 = 20`, or the loop's screen bounding-box diagonal under 48 px (two snap radii). Message: "That loop is too small. Draw a larger shape."
  3. Overlap check: reject if the new loop crosses any existing piece's boundary, contains an existing piece, or lies inside one. Message: "Pieces can't overlap. Draw each piece separately."
  4. On pass, push the piece, push `{ kind: 'close' }` on the undo stack, clear the working loop, and show "Piece added. Draw another, or Submit." (first piece: "Shape ready to submit." as today; with "Crossing repaired..." when `repaired`, as today).
  On a rejection at step 2 or 3, the loop is not discarded (today a too-small loop is thrown away). Instead the working loop is restored to its state before the closing segment, as if Undo were pressed once, so nothing the player drew is lost except the closing segment.
- Finalizing. Submit is enabled when at least one piece exists and no working loop is open. An open working loop disables Submit with the message "Close the open loop or Undo it to submit." There is no separate "done" gesture: Submit is the finalize step, as today.

The overlap check runs on the sphere, not on screen (pieces may have been drawn at different camera positions). Project the new loop and each existing piece into the LAEA plane about the new loop's area centroid (the same projection Shape uses), then: segment-segment intersection over all edge pairs (reuse the `intersects` helper in src/game/draw-stroke.js), and one point-in-polygon test each way for containment. Pieces are resampled at 25 km, so the cost is a few hundred thousand edge tests at worst, once per close.

Why reject overlaps instead of merging them: merging needs a polygon union library or a raster union whose result can't be turned back into a clean outline for the reveal and for storage. Rejection keeps every piece a simple polygon, keeps the union's area exact (the sum of piece areas), and the rule is easy to explain.

### 3.4 Minimum stroke and the cap

- A tap or a straight two-point line never counts by itself. Only a closed loop that passes the size check becomes a piece. A tap still places a vertex in an open working loop (today's behaviour: the next segment connects to it), so tap-to-tap polygon drawing keeps working.
- `MIN_PIECE_AREA_KM2 = 20` replaces today's `MIN_AREA_KM2 = 1000`. The new floor has to sit below the smallest piece the pool asks for: the smallest kept piece in the main pool is 258 km2 (in the Canary Islands) and in the Small Extents pool 94 km2 (in the Azores), see section 4.6. The 48 px screen check does the job the 1000 km2 floor used to do (rejecting an accidental scribble at the snap point) and works at any zoom. Side effect worth knowing: today's 1000 km2 floor can reject an accurate drawing of a Small Extents target, which run from 1,000 to 5,000 km2. The new floor removes that.
- Cap: 8 pieces. The largest kept piece count in either rebuilt pool is 8 (Vanuatu); the cap is also the build-time eligibility limit (section 5), so every target is drawable within the cap.

### 3.5 Undo, Clear, Move globe and Resume

One linear undo history covers everything; each press reverses the most recent action.

| Most recent action | Undo does | Message |
| --- | --- | --- |
| A segment added to the working loop | Removes that segment (today's behaviour). If the loop becomes empty, the working loop is gone and the start marker hides. | "Last segment removed." |
| A loop closed into a piece | Removes the piece and reopens the working loop exactly as it was before the closing segment (`rawBeforeClose`). For the common one-drag island, this removes the whole island in one press. | "Piece reopened." or, when the reopened loop is empty, "Piece removed." |
| Clear | Restores the snapshot of all pieces and the working loop taken at Clear time. | "Drawing restored." |

- Undo is enabled whenever the undo stack is non-empty. Today's three-deep "previous stroke restored" history disappears, because a new loop no longer replaces an old one.
- Clear removes every piece and the working loop in one step, and pushes `{ kind: 'clear', snapshot }`, so an accidental Clear is one Undo away. Clear is enabled when any piece or working loop exists.
- Move globe and Resume drawing: unchanged toggle of `state.drawInk`. Pieces and the working loop persist across the toggle; all are reprojected on every globe move by `refreshDrawPreview`, which now iterates the pieces plus the working loop. A segment can resume an open working loop after a move, as today.
- `beginDrawInteraction` (new round) resets pieces, working loop and undo stack.

### 3.6 Rendering

`#draw-path` carries every piece as a closed subpath plus the working loop as an open subpath, in one `d` attribute: `M...Z M...Z M...` (pieces are disjoint, so the default nonzero fill rule fills them correctly on submit). `#draw-close-path` and `#draw-start-point` refer only to the working loop and hide when there is none. No new DOM elements.

### 3.7 Copy

- Ink-on prompt, everywhere "Draw one closed loop." appears today (`draw-interaction.js`, three places): "Draw the shape. Islands can be separate loops."
- Explainer (src/game/draw-explainer.js): add one line, "Islands? Close one loop per piece." Exact wording is Sean's call (section 6).

### 3.8 Submit payload and what flows downstream

`onSubmit` receives `{ pieces: [{ vectors, repaired, areaKm2 }], vectors }`, where `vectors` is the concatenation of all pieces' vectors (kept only for callers that need a point cloud, such as reveal framing). Downstream changes in src/modes/draw-mode.js:

- Scoring: `scoreDrawing(stroke.pieces.map((p) => p.vectors), target)` (section 4 defines the multi-ring signature).
- Reveal framing: `frameDrawingReveal(target, stroke.vectors)` keeps working unchanged, since `boundingCap` takes a point set.
- Practice attempts (`saveAttempt`): store `pieces: stroke.pieces.map((p) => p.vectors)` instead of `vectors`. Old entries keep their `vectors` field; nothing reads attempts back for scoring.
- Daily rounds (`onRound`, `normalizeDrawing`, worker): see 3.9.
- Friends replay (`renderRoundDrawing`, `mountRoundFriends`): accept the stored form in 3.9 and split it into pieces before projecting.

### 3.9 Storage format for daily rounds

The worker's `normalizeDrawRound` (account-worker/src/friends.js) accepts only a flat `points` array of at most 800 `[lon, lat]` pairs and drops unknown fields. Keep `points` flat and add one optional field:

```
{ slot, points: [[lon, lat], ...], breaks: [i2, i3, ...], location, shape, size, total }
```

`breaks` lists the index in `points` where each piece after the first begins. Absent or empty means one piece, so every existing round is already valid in the new format. Worker validation: `breaks` is optional; if present it is an array of at most 7 integers, strictly increasing, each greater than 2 and less than `points.length - 2` (every piece keeps at least 3 points). Client `normalizeDrawing` returns `{ points, breaks }`; when the total exceeds `DAILY_DRAW_POINT_LIMIT` (800) it decimates each piece by the same stride, keeping at least 3 points per piece, instead of today's `slice`, which would cut off the last pieces entirely. An old client that reads a multi-piece round sees one flat polyline; that is cosmetic and short-lived (service worker update), and it cannot break scoring because stored rounds are never re-scored.

## 4. Union scoring and the piece floor

Ruling implemented: the drawing is scored as the union of all the player's pieces against the union of all of the target's kept pieces. This supersedes "only the main silhouette is scored".

### 4.1 Signatures

- `scoreDrawing(draw, target, options)`: `draw` is either one ring (today's form, an array of points) or an array of rings. Detect by `Array.isArray(draw[0]?.[0])`. A single ring is wrapped to `[ring]`. Points may be globe vectors (length 3, converted with `globeVectorToLonLat` as today) or `[lon, lat]`.
- Target rings: `target.parts` (new asset field, an array of `[lon, lat]` rings, section 4.6), falling back to `[target.silhouette]` when absent, so old fixtures and any cached asset keep working.
- `shapeScore(drawRings, targetRings, options)`: both arguments become arrays of rings; a single ring passed by an old caller is wrapped the same way.

With one ring on each side, every formula below reduces exactly to today's, so existing tests that use one ring keep their values (except where rotation now applies, section 6 lane D).

### 4.2 Size

```
D = sum of polygonArea(ring) over the player's rings
A = target.areaKm2   (= sum of polygonArea(ring) over target.parts, computed at build time)
Size = min(D, A) / max(D, A)          (unchanged formula)
```

The player's rings are disjoint by construction (section 3.3 rejects overlaps and containment), so the sum is the exact union area. Target parts are disjoint by construction of the source data.

### 4.3 Location

`areaCentroid(ring)` in src/game/draw-geometry.js is exact for one ring only, so the brief's "the area-weighted centroid already handles this" is true per ring, not for a set. Add:

```
unionAreaCentroid(rings) = normalize( sum over rings of polygonArea(r) * areaCentroid(r) )
```

For one ring this is exactly `areaCentroid(ring)`. For several rings it is the area-weighted mean direction of the per-ring centroids: the standard approximation for a set of disjoint regions, and the one the reference implementation used for every number in this document. Then:

```
distanceKm = angularDistance(unionAreaCentroid(drawRings), unionAreaCentroid(targetRings)) * EARTH_RADIUS_KM
Location = proximityScore(distanceKm, A)      (unchanged formula; A now includes all kept pieces)
```

The build stores `target.centroid = unionAreaCentroid(parts)` so reveal and selection code that reads `centroid` sees the same point scoring uses.

### 4.4 Shape, stated exactly

For each side separately (draw rings, target rings):

1. `c = unionAreaCentroid(rings)`; build the frame at `c` with the polar fix of section 1.2.
2. Project every ring with the existing LAEA `project(ring, c)`.
3. Planar area `a_j` and planar centroid `(x_j, y_j)` of each projected ring with the existing `planarCentroidArea`; union planar area `a = sum a_j`; union planar centroid `(X, Y) = sum a_j (x_j, y_j) / a`. Subtract `(X, Y)` from every point of every ring.

Then, as today but over ring sets:

4. Scale every draw ring by `k = sqrt(a_target / a_draw)`.
5. `targetRadius` and the draw radius are maxima over all points of all rings; `toleranceKm = 0.05 * targetRadius`; `half = (max(targetRadius, drawRadius) + toleranceKm) * 1.02`; 96 x 96 grid.
6. Rasterize all rings of one side into one mask in a single scanline pass: collect edge crossings from every ring of that side into the same per-row lists, then fill between crossings in pairs (even-odd). Because rings are disjoint this is exactly the union. Target rings that touch along a shared edge (two parts of one country across a border line) contribute that edge twice, and even-odd fills both sides correctly.
7. Dilate both masks by `toleranceKm` and compute IoU, with the rotation rule of section 1 applied to the draw mask as a whole about the draw's union planar centroid.

`rasterize(points, ...)` becomes `rasterize(rings, ...)`; that is the only structural change inside the raster code.

### 4.5 What a missing piece and an invented piece cost

Notation: target union area `A`, a target piece with area `s * A` (share `s`), a player's invented extra piece with area `e * A`. Totals use `Total = round(250 * Size + 350 * Shape + 400 * Location)` on a 0 to 1 scale for each component.

Missing piece (everything else drawn perfectly):

- Size: `D = (1 - s) A`, so `Size = 1 - s`, exactly.
- Location: the drawing's centroid moves toward the remaining pieces by `distanceKm ~= s / (1 - s) * d_s`, where `d_s` is the great-circle distance from the target's union centroid to the missing piece's centroid; Location is `proximityScore` of that distance. Because the proximity scale is at least 750 km, this is small for compact groups and only bites when a far piece is omitted (US without Alaska: 631 km, Location 977).
- Shape: if the drawing were neither recentred nor rescaled, IoU would be exactly `1 - s` before dilation. Shape normalisation does both: the remaining pieces are blown up by `1 / sqrt(1 - s)` about a centroid shifted toward them, so every coastline misses its target. Measured Shape falls by between about 1 and 5.5 times `s`, the multiplier being largest for small pieces of long or spread-out targets.

Extra invented piece (everything else perfect):

- Size: `Size = 1 / (1 + e)`, exactly.
- Location: the centroid moves by `e / (1 + e) * d_x`, where `d_x` is the invented piece's distance from the target's centroid.
- Shape: unnormalised IoU would be `1 / (1 + e)`; measured values are lower for the same reason as above.

Measured with the reference implementation, final piece rules of section 4.6 (displayed points, 0 to 1000):

| Target | Drawing | Size | Shape | Location | Total |
| --- | --- | ---: | ---: | ---: | ---: |
| Hawaii (state) | all 5 kept islands | 1000 | 1000 | 1000 | 1000 |
| Hawaii (state) | missing Maui (12.0%) | 880 | 597 | 1000 | 829 |
| Hawaii (state) | missing Molokai (4.2%) | 958 | 772 | 1000 | 910 |
| Hawaii (state) | Big Island only (missing 35.0%) | 650 | 228 | 987 | 637 |
| Fiji | missing Vanua Levu (35.9%) | 641 | 273 | 994 | 654 |
| Italy | missing Sardinia (8.0%) | 920 | 693 | 999 | 872 |
| Japan | missing Hokkaido (21.6%) | 784 | 579 | 960 | 783 |
| New Zealand | missing South Island (43.2%) | 568 | 554 | 936 | 710 |
| United States | missing Alaska (15.2%) | 848 | 536 | 977 | 791 |
| Solomon Islands | missing one island (12.6%) | 874 | 416 | 997 | 763 |
| Solomon Islands | largest island only (missing 76.0%) | 240 | 167 | 986 | 513 |
| Hawaii (state) | all islands plus an invented 5% piece 143 km out | 953 | 750 | 1000 | 901 |
| Hawaii (state) | plus invented 15%, 285 km out | 870 | 375 | 998 | 748 |
| Hawaii (state) | plus invented 30%, 285 km out | 770 | 245 | 995 | 676 |
| Italy | plus invented 5%, 619 km out | 953 | 774 | 999 | 909 |
| Italy | plus invented 15%, 1,237 km out | 870 | 385 | 970 | 740 |
| Italy | plus invented 30%, 1,237 km out | 770 | 193 | 943 | 637 |

Reading: a missing or invented piece costs roughly 3 to 5 times its area share in Shape, plus its share in Size. That is a strong incentive to draw every kept piece, which is what the ruling wants, and it is why the piece floor (4.6) must drop any piece a player can't reasonably be expected to draw. The multiplier is a property of Shape's normalisation, not a new rule; whether it is too harsh is listed for Sean in section 6.

Pieces the build dropped (below the floor, or far-off) are not in `target.parts`. If a player draws one anyway (say Lanai or Niihau for Hawaii), it is scored as an invented piece. Estimated, not measured: an extra 2 percent piece close in costs roughly 40 points, interpolating from the measured 5 percent row (99 points). Drawing dropped specks is therefore mildly penalised; the reveal should make clear which pieces counted (section 6, open decision 4).

### 4.6 Target geometry: pieces and the floor

Build-time definitions (build/make-draw-targets.mjs):

1. Rings: the outer ring of every polygon in the record, holes filled, as today.
2. Pieces: rings whose boundaries come within 10 km of each other are one piece (single-linkage). This joins land split by narrow straits or rivers in the source data (Thrace and Anatolia across the Bosphorus, Honshu, Kyushu and Shikoku, Sicily and the Italian mainland, East and West Falkland) and rings split at the antimeridian (Wrangel Island, the Bering Sea). Piece area is the sum of its rings' areas; share is piece area over the record's total area.
3. Piece floor: keep a piece only if its share is at least 3 percent. The largest piece is always kept.
4. Far-off rule: walk the remaining pieces from largest to smallest. A piece with share under 15 percent is dropped if adding it would more than double the bounding-cap radius of the pieces kept so far. Pieces at 15 percent or more are never dropped by this rule. This removes overseas territories (French Guiana from France, 12.7 percent but about 6,500 km away; distant Pacific holdings from the Japanese Empire extent) while keeping wide but genuine groups (Alaska with the United States, Papua and Sumatra with Indonesia, the Hawaiian chain, East Malaysia with Malaysia).
5. Ring floor inside kept pieces: keep a ring if it is the largest ring of its piece or its own area is at least 1 percent of the record's total area. This stops step 2 from dragging in coastal islets (without it, Island of Ireland would gain 868 rings of specks); it changes kept area by at most 8.6 percent on any record and does not flip any eligibility decision.
6. `target.parts` = the kept rings, largest first. `target.silhouette` stays as `parts[0]` for backward compatibility. `target.areaKm2` = sum of kept ring areas. `target.centroid` = `unionAreaCentroid(parts)`. `target.boundingCap` = bounding cap of all kept ring points. New field `target.pieceCount` = number of kept pieces (used only for the explainer hint and tests). `reduction` text becomes, for example, "5 of 14 pieces kept (96.4% of area); holes filled".

Why 3 percent:

- Cost logic: by 4.5 an omitted piece costs much more than its share (Molokai, 4.2 percent of Hawaii, costs 90 points when left out), so a 3 percent piece costs roughly 60 to 70 points when omitted (estimated by scaling the Molokai row). Below that line, pieces are specks at the target's framing and players skip them; keeping them would charge 40 or more points for skipping an island the player could barely see. Dropping them makes skipping them free.
- Margin: pieces within 0.3 points of the line in records that are otherwise eligible: Vanuatu 3.13 percent (kept), Altai Mountains 3.28 (kept), Roman Empire 3.02 (kept), British Empire 3.17 and 2.97 (both far away, so the far-off rule drops them anyway), Japanese Empire 2.84, Appalachian Mountains 2.78 (dropped). None is an island a player would expect to draw. The obvious alternatives are worse: with a 2 percent floor Lanai (2.01 percent of Hawaii) sits right on the line; with 5 percent, Molokai (4.0 percent) is dropped and the five-island Hawaii players picture loses an island. Pool counts are nearly flat across 2, 3 and 5 percent (main 421 / 422 / 421 before the kept-share rule), so the choice is about which pieces players must draw, not about eligibility.
- Drawability: the smallest kept piece is 258 km2 in the main pool and 94 km2 in the Small Extents pool, both well above the 20 km2 input floor of section 3.4.

The 3 percent floor plays the role of the competitor's "drop far-off territories", together with the far-off rule in step 4, which handles territories that are large but distant.

## 5. Pool impact from prod assets

Computed, not estimated, from woe-prod-deploy `assets/country-outlines.topo.json`, `assets/extents.json`, `assets/us-states.topo.json`, compared against the shipped `assets/draw-targets.json` (405 targets) and `assets/draw-targets-small.json` (27). Script: `analysis/pool.mjs` in this workdir (reads only; writes only into `analysis/`). Ring-to-ring distances use up to 600 vertices per ring, so a gap can be overstated by a few km on very detailed coasts; no decision below sits within that margin of the 10 km join distance.

### 5.1 Eligibility rules, old and new

| Rule | Today | v2 |
| --- | --- | --- |
| Main-part share | Largest component must be at least 85 percent of area, applied only to targets under 25,000 km2 (older, larger targets were grandfathered regardless of share) | Removed. Replaced by the three rules below. |
| Kept share | none | Kept rings (section 4.6) must cover at least 70 percent of the record's total area. Stops dust archipelagos whose drawable part misrepresents the place. |
| Piece count | 1 by construction | At most 8 kept pieces (the input cap). |
| Area floor and ceiling | Main pool 5,000 km2 and up; Small Extents 1,000 to under 5,000 km2; Russia standard 17.1 million km2 cap | Unchanged, applied to kept area (sum of kept rings). |
| Bounding cap | 80 degrees on the main ring | 80 degrees on all kept rings. |
| Line geometry, editorial exclusions | excluded | Unchanged. |

Why 70 percent: every record below it is a scatter of small islands (Bahamas country 52.3 percent kept, Bahamas extent 42.5, Aleutian Islands 53.9), where a drawing of the kept pieces would still not look like the place. The next records up are the Japanese Empire extent at 75.3 percent and the British Empire extent at 76.8 (both already in the pool, both keep their places). No record falls between 54 and 75 percent, so the exact threshold anywhere in that gap gives the same pool.

### 5.2 Resulting counts

| Pool | Today | v2 | Countries | Extents | States |
| --- | ---: | ---: | --- | --- | --- |
| Main | 405 | 419 | 162 to 168 | 195 to 202 | 48 to 49 |
| Small Extents | 27 | 31 | none | 27 to 31 | none |

No current target leaves either pool. Sensitivity: with the piece floor at 2 or 5 percent instead of 3, the main pool count before the kept-share rule is 421 or 421 instead of 422; Small Extents is 31 or 32. The floor changes which pieces must be drawn, not which targets exist.

### 5.3 Targets that enter

Main pool, 14 (kept area, kept pieces, share of the record's area kept):

| Target | Source | Kept km2 | Pieces | Kept | Excluded today because |
| --- | --- | ---: | ---: | ---: | --- |
| Fiji | country | 17,297 | 2 (Viti Levu; Vanua Levu with Taveuni) | 92.5% | main share 58.5% |
| Solomon Islands | country | 23,123 | 6 | 86.3% | main share 20.1% |
| Cyprus | country | 9,175 | 1 | 100% | main share 56.9%: the record joins touching outlines (Cyprus, Northern Cyprus, the UN buffer zone) that today count as separate components; they dissolve into one piece |
| Vanuatu | country | 11,133 | 8 | 92.7% | main share 33.8% |
| Trinidad and Tobago | country | 5,240 | 2 | 100% | largest component 4,938 km2, below the 5,000 km2 floor |
| Brunei | country | 5,722 | 1 (the two halves are 9 km apart) | 100% | main share 77.0% |
| Falkland Islands | extent | 11,629 | 1 (East and West Falkland, 5 km apart) | 99.8% | main share 54.8% |
| Hawaiian Islands | extent | 15,979 | 5 (Hawaii, Maui, Oahu, Kauai, Molokai) | 96.1% | main share 62.7% |
| Canary Islands | extent | 7,482 | 6 | 99.9% | main share 27.7% |
| Galapagos Islands | extent | 7,521 | 4 | 94.7% | main share 59.5% |
| Hebrides | extent | 6,697 | 3 | 95.0% | main share 30.1% |
| Andaman Islands | extent | 5,535 | 2 | 99.1% | main share 55.2% |
| Wrangel Island | extent | 7,657 | 1 (split at the antimeridian in the source) | 100% | main share 68.2% |
| Hawaii | state | 15,984 | 5 (same five islands; Lanai 2.0%, Niihau, Kahoolawe dropped) | 96.4% | main share 62.6% |

Kept km2 here is the sum of kept pieces before the 1 percent ring floor of 4.6 step 5; the floor trims kept area by at most 8.6 percent on any record and changes no row's eligibility.

Small Extents, 4 (each excluded today by the 85 percent gate): Daintree Rainforest (1,164 km2, 1 piece; main share 69.6% today because of specks within 10 km), Azores (2,215 km2, 6 pieces; 32.8%), Faroe Islands (1,300 km2, 2 pieces; 47.2%), Orkney Islands (1,050 km2, 1 piece; 57.4%).

Still excluded, by the 70 percent kept-share rule: Bahamas (country and extent), Aleutian Islands. By area (below 5,000 km2 kept, and not an extent for Small Extents): Cabo Verde, Comoros, Samoa, Mauritius and the other small island states.

### 5.4 Current targets whose scored geometry changes

51 of the 432 current targets (405 main plus 27 small) gain parts; the other 381 keep exactly one ring, identical to today's `silhouette`. The ones players will notice:

| Target | Today scores | v2 scores |
| --- | --- | --- |
| United States | contiguous 48 states | plus Alaska (15.4% of area) |
| Canada | mainland | plus Baffin Island |
| Japan | Honshu | Honshu with Kyushu and Shikoku (joined by straits), plus Hokkaido |
| Italy | mainland | mainland with Sicily (joined by the Strait of Messina), plus Sardinia |
| New Zealand | South Island only | both main islands |
| Indonesia | Borneo's Kalimantan | plus Sumatra, New Guinea's Papua, Sulawesi, Java (5 pieces) |
| Philippines | Luzon | 6 pieces |
| Malaysia | peninsula | plus East Malaysia |
| Norway | mainland | plus Svalbard (15.9%, kept by the 15 percent exemption from the far-off rule) |
| Greece | mainland | plus Crete |
| Turkey | Anatolia | plus Thrace (joined across the Bosphorus) |
| Scotland, Papua New Guinea, Azerbaijan, Equatorial Guinea, Timor-Leste, Palestine | main part | 2 pieces each |

Plus extents: the Bering Sea (its two antimeridian halves), Svalbard, the Appalachian, Ural, Altai and Drakensberg ranges, the Great Dividing Range, several peninsulas and empires. France is unchanged (French Guiana is removed by the far-off rule). Denmark is unchanged: its record's largest piece is Greenland and Denmark proper is 1.5 percent of the record, so the target named "Denmark" was already, and remains, Greenland's outline. That predates this design and is listed for Sean in section 6.

### 5.5 Knock-on effects

- Duplicate pair: Hawaii (state) and Hawaiian Islands (extent) are the same five islands. `selectDrawTargets`' `similar()` test (area ratio over 0.92 and cap ratio over 0.94) already keeps both out of one practice session. The Daily queue only de-duplicates by id, so both could appear within days of each other. Recommendation in section 6.
- Daily schedule: `dailyDrawQueue` shuffles the whole eligible pool with a fixed seed, so adding 14 targets changes which targets future days get, exactly as the 238 to 405 expansion did. Days already started keep their stored `target_ids`.
- Build script: `existingTargetsIdentical` in build/make-draw-targets.mjs will throw, because 51 targets legitimately change. Replace it with a written diff in the build report (id, old area, new area, old and new piece count) and an explicit allowlist check: any changed id not explained by the new rules fails the build.

### 5.6 Migration: existing drawings and scores are unaffected

- Scores are stored as numbers and never recomputed. Daily rounds keep `location`, `shape`, `size`, `total` in `daily_draw_sessions.rounds`; practice keeps `score` in localStorage attempts and the best total under `where-on-earth-draw-best-v1`; friend views render stored numbers through the flat-score branch of `renderRoundScores`. Nothing in the client or worker calls `scoreDrawing` on a stored drawing.
- Stored drawings stay valid: a round without `breaks` is one piece (section 3.9), which is exactly what every existing round is. Replays render unchanged.
- What does change: the same single-loop drawing, if drawn again after deploy, can score differently in two cases only: (a) it is tilted more than 15 degrees from the best fit (section 1), or (b) its target is one of the 51 whose geometry gained parts. That is the intended effect of both rulings. The one visible seam is a Daily day that straddles the deploy: two friends with identical drawings could score differently. Deploying shortly after the Daily rollover avoids it (section 6).

## 6. Implementation lanes and open decisions

All paths are in ~/workspace/map-game/woe-prod-deploy. The reference implementation in this workdir (`analysis/shape-v2.mjs`, `analysis/pool.mjs`) is the oracle for expected numbers; lanes may copy logic from it but must not import it from production code.

### 6.1 Lanes

Lanes A, B and C touch disjoint files and can run in parallel. Lane D runs after all three land.

**Lane A: input (multi-stroke drawing, storage format)**

Files:
- New `src/game/draw-pieces.js`: the pure state machine of section 3 with no DOM: `createDrawingState()`, `addSegment(state, points, vectors)`, `closeWorkingLoop(state, { validate })`, `undo(state)`, `clear(state)`, `canSubmit(state)`, plus `piecesOverlap(ringA, ringB)` (LAEA projection plus segment and containment tests).
- `src/game/draw-interaction.js`: wire the DOM to draw-pieces.js; rendering per 3.6; messages per 3.3, 3.5, 3.7; `MIN_PIECE_AREA_KM2 = 20`, 48 px screen check, `MAX_PIECES = 8`; submit payload per 3.8.
- `src/game/draw-stroke.js`: export the existing `intersects` helper.
- `src/modes/draw-mode.js`: pass `stroke.pieces` to scoring; `saveAttempt` stores `pieces`; `onRound` passes pieces; `renderRoundDrawing` splits stored `points` by `breaks`.
- `src/modes/daily-draw.js`: `normalizeDrawing` returns `{ points, breaks }` with per-piece decimation to 800 points total.
- `src/modes/daily-draw-friends.js`: pass `breaks` through to `renderDrawing`.
- `account-worker/src/friends.js`: `normalizeDrawRound` accepts and validates optional `breaks` (3.9) and returns it.
- `src/game/draw-explainer.js`: one copy line (decision 9).

Test anchors (new `test/draw-pieces.test.mjs` unless noted):
- A1 Closing a second loop adds a piece and leaves the first intact.
- A2 A loop that crosses an existing piece is rejected; the working loop is restored to its state before the closing segment; the piece count is unchanged.
- A3 A loop fully inside an existing piece, and one fully containing it, are both rejected.
- A4 Undo after a close reopens the loop; for a one-segment piece the piece is gone and the working loop is empty.
- A5 Clear then Undo restores every piece and the open working loop.
- A6 A pointerdown with 8 pieces and no working loop changes nothing.
- A7 A 19 km2 loop and a loop under 48 px screen diagonal are rejected; a 21 km2 loop of at least 48 px is accepted.
- A8 `canSubmit` is false with an open working loop and true with at least one piece and none open.
- A9 `normalizeDrawing` with 3 pieces of 400 points each returns at most 800 points, at least 3 per piece, and correct `breaks`; one piece returns no `breaks`.
- A10 (account-worker test suite) `normalizeDrawRound` accepts a round without `breaks` exactly as today, accepts valid `breaks`, and rejects non-increasing, out-of-range or more than 7 breaks.
- Existing `test/draw-mode.test.mjs` passes unchanged.

**Lane B: scoring (rotation and union)**

Files:
- `src/game/draw-geometry.js`: add `unionAreaCentroid(rings)`.
- `src/game/draw-scoring.js`: polar frame fix (1.2); ring-set flattening, scaling, rasterizing (4.4); rotation weight and search (1.3, 1.5); return fields (1.6); `scoreDrawing` multi-ring signature and Location and Size over ring sets (4.1 to 4.3); target rings from `target.parts ?? [target.silhouette]`.

Test anchors (extend `test/draw-scoring.test.mjs`):
- B1 `rotationWeight` returns 1, 1, 0.933, 0.8, 0.6, 0.4, 0, 0 at 0, 15, 20, 30, 45, 60, 90, 180 degrees (to 3 decimals).
- B2 Perfect tracings of the pool targets Chile, Italy, Crete, Lake Malawi rotated about their centroids on the sphere score these displayed Shapes at 96 resolution: Chile 1000, 933, 800, 600, 49, 594 at 15, 20, 30, 45, 90, 180 degrees; Italy 1000, 933, 800, 600, 164, 422; Crete 1000, 933, 800, 600, 165, 644; Lake Malawi 1000, 933, 800, 600, 129, 831. Allow plus or minus 2 for floating differences.
- B3 Single-ring parity: for any drawing whose best twist under the old full search lies within plus or minus 15 degrees, the new Shape is greater than or equal to the old (equal unless the old coarse search missed the peak).
- B4 Calibration anchors: a fixture `test/fixtures/draw-anchors.json` holding Sean's five real anchor drawings and targets (decision 6). Until it exists, use the synthetic reconstructions from section 2: Crete synthetic Shape 865 unchanged, Algeria clipped at 28.75 N moves 733 to 719, Kansas plus Nebraska over Iowa moves 704 to 703.
- B5 Multi-ring: Hawaii (state) with all five kept islands drawn exactly scores 1000; omitting Maui scores 829; omitting Molokai scores 910; the US without Alaska scores 791 (section 4.5 table, plus or minus 2).
- B6 Polar frame: Svalbard's kept parts, rotated on the sphere 8 degrees south (about an east-west axis through 15 E, so the drawing's centroid sits near 70 N while the target's stays near 78 N), score Shape at least 970 with `twistDeg` within plus or minus 3. Measured with the reference: 984, twist +1. Under the legacy frame the same drawing's best fit is a 163 degree twist, which the new rotation rule would punish.
- B7 Location for one ring is bit-identical to today's (`unionAreaCentroid([r])` equals `areaCentroid(r)`).
- Existing tests in `test/draw-scoring.test.mjs` and `test/draw-scoring-battery.test.mjs` pass unchanged (none rotates a drawing beyond 15 degrees; verify, and if one does, update its expectation with a comment pointing to this doc).

**Lane C: pool rebuild**

Files:
- `build/make-draw-targets.mjs`: pieces, floor, far-off rule, ring floor, kept-share and piece-count rules, new asset fields (4.6, 5.1); remove the 85 percent gate and the `PREVIOUS_MIN_AREA` grandfathering; replace `existingTargetsIdentical` with the diff and allowlist of 5.5; new `rules` object `{ minAreaKm2, maxBoundingCapDeg: 80, pieceJoinKm: 10, pieceFloorShare: 0.03, farOffExemptShare: 0.15, farOffCapGrowth: 2, ringFloorShare: 0.01, minKeptShare: 0.70, maxPieces: 8 }`.
- `build/make-draw-targets-small.mjs`: inherits the same rules (it imports the main builder).
- Regenerated `assets/draw-targets.json`, `assets/draw-targets-small.json`, and the build report.
- Any editorial exclusions Sean approves from decisions 3, 5 and 7.

Test anchors (new `test/draw-pool-v2.test.mjs`):
- C1 Main pool 419 targets (168 countries, 202 extents, 49 states); Small Extents 31. Adjust only by Sean-approved editorial exclusions.
- C2 Fiji 2 pieces, Solomon Islands 6, Cyprus 1, Falkland Islands 1, Hawaii (state) 5, Vanuatu 8; Bahamas and Aleutian Islands absent.
- C3 Every one of today's 405 main and 27 small ids is still present.
- C4 Every target has `parts.length >= 1`, `parts[0]` deep-equal to `silhouette`, `pieceCount <= 8`, kept share at least 0.70, and `areaKm2` equal to the sum of `parts` areas within 0.01 percent.
- C5 The set of current ids whose `parts` has more than one ring equals the 51-id list in this doc's analysis (`analysis/pool.mjs` regenerates it), unless editorial decisions change it.
- C6 Report the asset size before and after; flag if `draw-targets.json` grows more than 25 percent (it is 3.9 MB today).

**Lane D: tests and integration**

After A, B and C land on one branch:
- Run the full suite (`node --test "test/*.mjs"` and the account-worker suite).
- Add an end-to-end check in the style of the existing draw-mode test: a scripted two-piece drawing of Fiji goes from input through `scoreDrawing` to the stored Daily record (with `breaks`) and back through the friends replay split.
- Replay B4 against real anchors once decision 6 delivers them, and write the before and after table into the lane report.
- Verify the reveal framing on a multi-piece target (Hawaii, Indonesia) frames all pieces.

### 6.2 Decisions for Sean

Each item below stands alone. The recommendation comes first, then what happens under each option.

1. **How strict is the tilt rule?** Recommended: free within 15 degrees either way, then Shape drops 10 percent for every further 7.5 degrees, reaching nothing at 90 degrees (after that the drawing is scored as drawn). A perfectly traced Italy tilted 30 degrees scores 70 points less than an upright one; tilted 45 degrees, up to 140 less. Alternative: a hard cutoff (no rotation credit at all past 15 degrees), which makes 14 and 16 degrees differ by hundreds of points on long shapes.
2. **How much should a missing island cost?** Recommended: keep the math as is. Leaving out a piece costs its area share in Size plus about 3 to 5 times its share in Shape. Example: Hawaii without Maui (12 percent of the area) scores 829 instead of 1000; Italy without Sardinia (8 percent) scores 872. Alternative: soften Shape for missing pieces, which needs a new rule and weakens the reason to draw islands at all. Revisit after a week of real play.
3. **Which far-flung parts belong to a country?** Recommended: accept the rules' result for Alaska (in the United States), Hokkaido (Japan), Baffin Island (Canada), East Malaysia, and Sumatra, Papua, Sulawesi and Java (Indonesia), but drop Svalbard from Norway with a one-line editorial exclusion, because players picture mainland Norway. Under the rules as written, Norway's target includes Svalbard (16 percent of its area, 657 km offshore) and a mainland-only Norway would score roughly 200 points less (estimated from the measured United States without Alaska, 15 percent of the area, which scores 791).
4. **Should the reveal show which pieces counted?** Recommended: yes, as a small follow-up after v2 ships. Today the reveal draws the full outline of a country, including parts the score ignores (French Guiana for France, tiny islets). Under v2 a player who draws Lanai for Hawaii loses a few dozen points for a piece the outline shows but the score dropped. Option now: outline only `target.parts` in the reveal; option later: same, after watching whether players notice.
5. **Hawaii appears twice.** The new pool admits both the state Hawaii and the extent Hawaiian Islands, which are the same five islands. Practice never shows both in one session, but the Daily could serve them days apart. Recommended: exclude the Hawaiian Islands extent from the Draw pools (it stays in other modes). Alternative: keep both and accept the near-repeat.
6. **The Iowa anchor of 53, and checking the other anchors on real drawings.** Under the current formula, a drawing centred over Kansas and Nebraska can't score below about 356, because Location alone pays that much at 521 km. So 53 came from an earlier scoring version or a different drawing. Recommended: let the scoring lane read your five anchor rounds from the production database so it can re-score your actual drawings instead of the synthetic stand-ins in section 2. That needs a Cloudflare API token with read access to the `woe-accounts` D1 database (Cloudflare dashboard, My Profile, API Tokens, Create Token, template "Read D1" or a custom token with Account, D1, Read), given through the secure credential flow. Alternative: tell us which round the 53 came from and skip the real-drawing check.
7. **"Denmark" is Greenland today, and v2 keeps it that way.** The country record combines Denmark, Greenland and the Faroe Islands; Greenland is 97 percent of the area, so the Draw target named Denmark has always been Greenland's outline. Recommended: build the Denmark target from Denmark's own outline only (Jutland plus the islands, about 43,000 km2, which the new piece rules handle), as a separate small fix. Alternative: rename the target Greenland.
8. **When to deploy.** Recommended: right after the Daily rolls over, so no Daily day mixes old and new scoring. Otherwise two friends who draw the same thing on the deploy day could get different scores.
9. **Explainer copy.** Recommended line: "Islands? Close one loop per piece." Ink prompt: "Draw the shape. Islands can be separate loops."
10. **Archipelagos of dust stay out.** Recommended: require the drawable pieces to cover at least 70 percent of a place's area. This keeps out the Bahamas and the Aleutian Islands, where the drawable part would be about half the place. Alternative: admit them, and players are asked to draw a few big islands of a chain that mostly isn't there.
