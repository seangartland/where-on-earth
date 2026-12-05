# Draw the Shape explainer report

## Delivered

- The first Draw the Shape entry now opens the scorecard explainer before a target is selected. Its markup is in `index.html`; its phone-first styles and inline SVG treatment are in `src/styles/game.css`.
- `src/modes/draw-mode.js` gates the entry. The Start drawing button begins the existing session flow. The close button, backdrop, and Escape dismiss to Practice without starting a round.
- The seen flag is `where-on-earth-draw-explainer-seen-v1` in localStorage. Its dependency-free predicate lives in `src/game/draw-explainer.js`, with coverage in `test/draw-mode.test.mjs` for unset and set storage.
- No existing Draw help surface was present, so no persistent re-open control was added.

## Verification

- `node --test "test/*.mjs"` passes.
- `git diff --check` passes.

## Phone check for Sean

- At 390px wide, confirm the card stays within the viewport, the Start drawing button begins Round 1, and clearing site data brings the explainer back on the next Draw entry.
