# Draw controls one-row report

## Markup and layout

`#draw-controls` now has its unchanged hint row and one `.draw-controls__row` containing Undo, Clear, Move, and Submit. The former submit-only row was removed.

The row remains within `min(362px, calc(100vw - 28px))`. Undo and Clear use `flex: 0 0 52px`; Move uses `flex-grow: 1`; Submit uses `flex-grow: 1.25`. All controls retain the existing 48px minimum height, pill styling, disabled behavior, and Submit gold primary styling.

## Toggle labels

`index.html` initializes the visible label as `Move` with `aria-label` and `title` set to `Move globe`. `src/game/draw-interaction.js` changes the visible label to `Resume` while moving, retaining `Resume drawing` for both accessible attributes, then returns to `Move` and `Move globe` when drawing resumes. It also resets this state when a new round begins. `test/draw-interaction.test.mjs` now asserts the short labels, accessible full labels, and single action row.

## Verification

`node --test "test/*.mjs"` ran 320 tests: 317 passed and 3 failed before their assertions because the checkout lacks the unrelated declared `sharp` dependency used by the image-mirror test modules. The draw-control tests passed. `node --check src/game/draw-interaction.js` passed. The conflict-marker check found none.

## Deviation

The full-suite pass requested by the brief could not be achieved without installing the unrelated missing image-mirror dependency; no dependency or unrelated test changes were made.
