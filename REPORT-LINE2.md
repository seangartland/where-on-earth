# Draw line thinner

## Changes

- `src/styles/game.css`: `.draw-path` stroke width changed from `4` to `3`; its drop-shadow blur changed from `3px` to `2px` and color-mix alpha from `55%` to `50%`.
- `src/game/draw-interaction.js`: `renderPath` inline drop-shadow blur changed from `3px` to `2px` and color-mix alpha from `55%` to `50%`.

## Verification

`node --test "test/*.mjs"` passed: 338 tests passed, 0 failed. `node --check src/game/draw-interaction.js`, the conflict-marker scan, and `git diff --check` also passed.
