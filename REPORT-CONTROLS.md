# Draw controls report

The controls now use a hint row, one action row containing Undo, Clear drawing, and Move globe, followed by the full-width Submit row. Undo and Clear drawing use 20px inline SVG icons with matching labels and titles.

The ghost text came from `setMessage()` continuing to update the floating `#draw-message` while move mode was active. `setControlsVisible(visible)` now makes the controls state authoritative: when controls are visible, it sets `#draw-message.hidden` to true. It is called when drawing begins, after either move-mode transition, and immediately before submission. The pre-draw state calls it with false, restoring the original position prompt.

Suite result: `node --test "test/*.mjs"` ran 317 tests: 313 passed and 4 failed because this checkout lacks the `sharp` package and `scoring-lab-ref/battery.mjs`. The added draw-controls test passed, as did `node --check src/game/draw-interaction.js`, the conflict-marker check, and `git diff --check`.

Deviation: none.
