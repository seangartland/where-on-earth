# Draw round Move start report

## Changed

- Removed the standalone Draw start button from `index.html`, its UI wiring and click handler, and its unused CSS selector.
- Draw rounds now enter with the controls visible, `drawInk` false, the toggle labeled Draw, and the position hint visible in the controls.
- The Draw toggle now performs the former start-button transition into ink mode: it locks globe input, changes to Move, and shows the closed-loop hint.
- Clear now restores the initial Move state and writes the position hint to both guidance elements. Undo, Clear, and Submit remain disabled when no stroke exists through the existing `syncButtons` behavior.
- Added a source-level test for the visible Move-start controls and the Clear reset state.
- Retargeted `measure-draw-controls.mjs` to this worktree.

## Removed control proof

Ran this exact-control search across the shipped page, source, and tests:

```
rg -nP '#draw-start(?![-[:alnum:]_])|id="draw-start"(?![-[:alnum:]_])' index.html src test
```

It produced no matches. The retained `draw-start-point` SVG marker is a different element and remains in use for closing a drawn loop.

## Explainer copy

The first-session explainer gate is unchanged. Its Start drawing CTA does not name the removed control, so no copy change was needed.

## Verification

- `node --check src/game/draw-interaction.js` passed.
- `node --test test/*.test.mjs` completed with 70 passing tests. The only failures were the three allowed pre-existing image-mirror tests: `image-mirror-transcode`, `image-mirror-upload`, and `image-mirror-verify-image`. Each fails because the `sharp` package is unavailable.
- The retargeted `node measure-draw-controls.mjs` was run in the foreground for 390 px and 360 px. Chromium exited before opening a page because this managed sandbox denies its Crashpad socket `setsockopt` call. No browser measurement could be produced here. The controls row composition and its width rule are unchanged by this patch: `min(362px, calc(100vw - 28px))`, which resolves to 362 px at 390 px and 332 px at 360 px. The harness remains ready to confirm button overflow and clipping in an environment where Chromium can launch.

## Git and deployment

No deployment was attempted. The functional commit attempt was blocked because `.git/index.lock` cannot be created on the read-only Git mount. The changes and this report remain in the worktree, so no commit or push was possible.
