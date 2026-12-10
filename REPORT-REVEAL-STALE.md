# Reveal stale-content fix report

Implemented the Sketch reveal reset in `src/modes/draw-mode.js`.

On each `reveal()` entry, before the card is unhidden, `resetRevealCard()` now:

- destroys the prior round friends widget and clears its host;
- clears the prior place name and component list;
- restores the existing `Scoring…` placeholder;
- empties and hides the prior best line.

The reveal sequence and its timing are unchanged. The new target name is set
after reset, while score rendering still occurs only in the existing
`showScore` callback.

## Markup audit

`#draw-reveal` contains only these round-specific surfaces: reveal name,
score, component list, best line, and friends host. There are no XP, streak,
or other per-round labels in this card.

`#draw-results` keeps XP and streak-like text in its session-level header,
not in its selected-round card. The selected-round card has name, score,
components, best line, and friends host. Its best line is already repainted
synchronously by `renderResultCard()`. `showResultRound()` now destroys the
old friends widget and empties `#draw-result-round-friends` before starting
the new round's asynchronous friends load, so prior chips cannot flash.

## Verification

Ran targeted tests only:

```text
node --test test/reveal-stale.test.mjs test/draw-mode.test.mjs test/daily-draw-friends.test.mjs
```

Result: 3 test files passed, 0 failed. Also ran
`node --check src/modes/draw-mode.js` successfully.

`test/reveal-stale.test.mjs` includes a small DOM-like simulation that proves
both reset helpers destroy the old widget and empty their hosts, plus source
ordering assertions that each reset happens before new content is painted.

No files in `build/` or `assets/` were modified. The full suite was not run.
