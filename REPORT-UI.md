# Draw UI cleanup report

## 1. Untimed rounds

Removed the Draw header timer element and its animation-frame timer code. Draw now shows only the round and clue in its header.

## 2. Compact reveal card

Reduced the reveal card padding, title and total sizes, component spacing, component padding, and fact text size. This makes the card shorter so the answer and drawing remain more visible.

## 3. Reduced results copy

The reveal card retains the target name, total, Size, Shape, Location, their one-line facts, and Next round.

Removed text inventory:

- `Shape revealed`
- The timer value such as `20s`
- The score-band verdict appended to the total, including values such as `Keep sketching`
- `Compared after centering, scaling and rotation`
- `Hold to compare aligned shape`
- `Aligned shape comparison`

The Shape fact is now the compact factual label `Normalized overlap`.

## 4. Comparison control

Removed the hold-to-compare button, its active styling, and every pointer handler that drove it.

## 5. Reveal anchoring

Root cause: after submission, the stroke was left at the screen coordinates captured while drawing. The frame refresh only reprojected its stored globe vectors while `gameMode` was `draw`, not `draw-reveal`, so moving the globe left the SVG path fixed on the display.

The refresh now also runs during `draw-reveal`. Every animation frame projects the completed shape from its stored geographic vectors after the globe quaternion updates. The stroke therefore moves with the map during reveal without changing the stored vectors or scoring path.

## 6. Score scales

Before this change, the total was already shown out of 1,000, while Size, Shape, and Location were rounded from their normalized values to a 0 to 100 display scale. All four values now use the 1,000-point scale. The normalized scoring inputs, weights, and total calculation are unchanged.

## 7. Draw reveal framing

On submission, the game builds a cap around the saved geographic drawing and combines it with the target's stored bounding cap. It adds four degrees of padding, frames opposite points on that combined cap through the existing reveal camera solver, and lets the normal camera damping settle before the 1.1-second truth-outline draw completes. Because the submitted path continues to reproject from its saved vectors, it remains map-anchored throughout that move.

Phone-only check: draw a shape a few countries from the requested target, submit it, and confirm that the settled reveal keeps the full pink drawing and truth outline visible together. Also confirm this with a tall phone viewport, where the header and reveal card reduce the unobscured map strip.

## Verification

- Added coverage for 1,000-point displayed components and the combined-cap reveal framing, alongside the existing Draw UI coverage.
- Ran `node --test "test/*.mjs"` successfully.
- Phone-only check: on a touch device, submit a shape, then drag and pinch the globe on the reveal card. The pink submitted shape should stay attached to the same geographic feature while the truth outline and map move. Also confirm the smaller card leaves more map visible.

No normalized scoring math, target data, or other modes were changed.
