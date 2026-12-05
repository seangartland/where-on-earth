# Reveal fix report

## A. Bottom controls

The drawing controls are now a fixed four-row bottom stack: one contextual hint, Undo and Clear, Move globe or Resume drawing, and Submit. The floating pre-draw message is hidden when the stack opens, so it cannot overlap any control. Ink mode shows `Draw one closed loop.` and move mode shows `Drag to spin · Pinch to zoom` in the single hint row.

I could not capture a 390px browser render in this environment. The markup and CSS assert one container per row, and the interaction state makes the two contextual hints mutually exclusive. Sean's phone remains the appropriate final visual check for safe-area behavior and touch spacing.

## B. Reveal framing

Submitted stroke vectors now decode with `globeVectorToLonLat`, matching their globe-local convention. Target bounding caps already use the geographic-vector convention used by `boundingCap`, `combinedBoundingCap`, and `frameRevealCap`; their centers are normalized before combining. The combined cap gets the existing 4 degree padding when sensible.

The target-favoring rule is: use the target cap alone when the combined radius is greater than the target radius plus 25 degrees, then apply the 4 degree padding. The outline waits for the reveal camera's arrival signal rather than a zero-delay timer.

Numeric tests cover an Afghanistan-adjacent globe-convention stroke, an opposite-side target-favored frame, and the mirrored-decoding regression.

## C. Score facts

Size uses `score.raw.drawAreaKm2` and `score.raw.targetAreaKm2` to present rounded percent larger, percent smaller, or Same size. Shape uses the underlying `score.shape` overlap value as a rounded similarity percentage. Location remains the rounded `score.raw.distanceKm` between centers.

## Verification

`node --test "test/*.mjs"` passes: 306 tests.

Conflict-marker sweep found none. `node --check` passed for every changed JavaScript file.
