# Draw rotation fix report

## Sean's ruling and idle drift root cause

Sean ruled that idle drift belongs only on the Home Screen. Previously, `src/main.js` enabled idle drift after seven seconds whenever no pin was active and the mode was not `review`. Draw rounds have no pin, and drawing does not update `state.lastInteraction`, so the home-style `AUTO_SPIN` engaged during a draw round and moved the globe on its own.

The drift condition now requires `state.gameMode === 'start'`. The seven-second threshold and `AUTO_SPIN` rate are unchanged. Idle drift is therefore zero in every game mode, regardless of pin state or recent interaction. Drawing does not now update `lastInteraction`; no other consumer required that behavior change.

## Earlier ink-mode control lock

The shared globe controls in `src/globe/pin.js` ignore new pointer events while ink mode is active, but they retained pointers that were already tracked when ink mode opened. The animation frame then continued to call `applyDrag` for those pointers. Residual fling and idle-spin state could also continue after ink opened. Touch exposed this most readily because a phone can leave an active pointer in the shared pointer map while the Draw control is activated.

## Change

Ink mode now calls `lockViewInput` in the shared controls layer. It clears tracked pointers, cancels spin and reveal motion, and freezes the current zoom target. The shared lock predicate guards pointer, wheel, and frame-driven drag paths. The frame loop also skips spin and zoom motion while ink mode is active. Leaving ink mode restores normal controls through the existing state transition.

## Verification

Ran `node --test "test/*.mjs"` successfully. Added a source-level test for the shared ink-mode lock wiring in `test/draw-interaction.test.mjs`.

The Node harness cannot exercise the browser canvas, phone pointer-capture path, or real-time idle behavior. A phone should still be checked manually: enter Draw, wait past seven seconds while drawing and confirm the globe never drifts; make a one-finger stroke; add a second finger and pinch; then submit or leave Draw and confirm normal rotation and zoom return. The Home Screen should also be checked after seven seconds of inactivity to confirm its idle drift still occurs.
