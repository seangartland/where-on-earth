# Draw rotation fix report

## Root cause

The shared globe controls in `src/globe/pin.js` ignore new pointer events while ink mode is active, but they retained pointers that were already tracked when ink mode opened. The animation frame then continued to call `applyDrag` for those pointers. Residual fling and idle-spin state could also continue after ink opened. Touch exposed this most readily because a phone can leave an active pointer in the shared pointer map while the Draw control is activated.

## Change

Ink mode now calls `lockViewInput` in the shared controls layer. It clears tracked pointers, cancels spin and reveal motion, and freezes the current zoom target. The shared lock predicate guards pointer, wheel, and frame-driven drag paths. The frame loop also skips spin and zoom motion while ink mode is active. Leaving ink mode restores normal controls through the existing state transition.

## Verification

Ran `node --test "test/*.mjs"` successfully. Added a source-level test for the shared ink-mode lock wiring in `test/draw-interaction.test.mjs`.

The Node harness cannot exercise the browser canvas and phone pointer-capture path. A phone should still be checked manually: enter Draw, make a one-finger stroke, add a second finger and pinch, then submit or leave Draw and confirm normal rotation and zoom return.
