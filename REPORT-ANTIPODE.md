# Antipodal Sketch reveal report

Implemented the near-antipodal drawing reveal in the shared draw framing path.

## Behavior

- A normal combined cap still takes the existing one-frame reveal path.
- If the combined cap plus padding cannot fit inside 84 degrees, the camera frames the truth, waits 1.2 seconds after camera arrival, widens to an 84 degree cap, then settles on the drawing cap.
- Camera movement uses the existing reveal targets and damping. Each leg follows the camera's shortest yaw route, with no snap.
- The nominal sequence is about 3.6 to 4.1 seconds including initial arrival: target approach, 1.2 second reading hold, wide turn, and drawing settle.
- Reduced-motion users receive only the target frame.
- Pointer, wheel, and click input cancel the active sequence immediately. A new sequence and `clearReveal()` also cancel it and clear pending timers.

## Files changed

- `src/game/draw-reveal-framing.js`: pure fit, antipodal, and reduced-motion decision plan.
- `src/game/draw-reveal-sequence.js`: centralized cancellable target, wide, drawing sequence.
- `src/modes/draw-mode.js`: uses that controller for live, result, and friend drawing framing.
- `src/globe/reveal.js`: cancels the controller whenever a reveal is cleared.
- `test/draw-mode.test.mjs`: decision and cancellation coverage.

## Verification

`node --check` passed for all four changed source modules.

`node test/draw-mode.test.mjs` passed 16 tests, including the new decision and cancellation tests. It retains the two documented pre-existing failures in `test/draw-mode.test.mjs`:

1. seeded draw sessions throws reading a missing `boundingCap.radiusDeg`
2. regenerated target names reports 584 unique names for 590 targets

No purpose-built browser scenario exists here to submit a Spain target with a New Zealand drawing and capture all three reveal phases, so image capture was not feasible non-interactively.

Manual check: start Draw, submit a small sketch over New Zealand when the target is Spain, and observe target, a whole-globe turn, then the New Zealand drawing. Repeat with Reduced Motion enabled and verify it stays on Spain. During the turn, drag, pinch, wheel, or tap a result/friend chip and verify the camera immediately remains under user control.

## Check-back verification (2026-12-10 19:05 PT)

Diff against local main 0fe8360 was exactly the five named files. One defect
found and fixed before ship: a user touch before camera arrival cancelled
onTargetArrival, which carries truth, score and the round save (and a canvas
drag nulls revealView, so arrival would never fire). User input now delivers
that callback exactly once while cancelling the camera journey;
programmatic cancels (clearReveal, supersede) deliver nothing. Regression
test added. The structural sketch-results assertion was pointed at the new
shared finishDrawReveal. Tests: draw-mode 17 pass, 2 documented pre-existing
failures; sketch-results-screen 17/17; draw-round-cleanup 3/3.

Timing honesty: legs end on the strict arrival threshold (0.005 rad, lambda
4.8 damping), about 1.1-1.3s per leg computed, so submit to settled drawing
is roughly 4.8-5.1s, not 3.6-4.1s; the camera looks settled well before the
threshold, and any touch skips the rest. Computed from the damping constants,
not measured on a phone.
