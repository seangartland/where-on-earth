# Draw resume repair

The active outline is now one working loop. Each pointer stroke appends to its existing screen and globe-space points. A stroke only finalizes when its final point is within the existing 24px snap distance of the loop start. Otherwise it remains active, Submit is disabled, and the player sees: "Keep drawing and close the loop at the start point."

`refreshDrawPreview` now reprojects working `rawVectors` as well as completed-loop vectors while the globe is being moved. Undo removes the active loop's last segment; after completion, the existing history restore path remains in use.

Verification: `node --test "test/*.mjs"` ran 310 tests successfully. Its three failures are unrelated image-mirror tests that cannot import the missing `sharp` package in this checkout. The draw-interaction tests pass. The conflict-marker scan, `node --check` for both changed JavaScript files, and `git diff --check` pass.
