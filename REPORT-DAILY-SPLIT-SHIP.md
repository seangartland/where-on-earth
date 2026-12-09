# Report: Daily split Treatment 1 (visual-led) shipped as default home

## Files changed

- `assets/daily-split/pin.jpg`, `assets/daily-split/sketch.jpg` — copied
  unchanged from `woe-daily-split-build`.
- `src/styles/game.css` — added the `.daily-split` rule set (base rules
  only, no `.daily-split--2` treatment-2 overrides) right after the
  `#play-button` grid-placement rules in the home-panels grid area, plus
  a `.daily-split { height: 140px; }` line in the existing
  `@media (max-height: 720px)` short-screen block alongside
  `#play-button`'s own override.
- `src/modes/daily-split.js` — new production module, adapted from
  `daily-split-mockup.js`: no URL flag, no treatment switch, always
  renders the visual-led (treatment 1) layout; function renamed to
  `setupDailySplit`. Keeps live Pin/Sketch state text, the streak chip,
  the aria labels, and the `/pin` and `/sketch` links.
- `src/main.js` — imports `setupDailySplit` and calls it right after the
  import block (the same point the reference calls
  `setupDailySplitMockup()`), before any other home setup.

## Drift adaptation

The home markup had not drifted at the DOM/CSS level: `index.html` still
has `#play-button` inside `.mode-buttons.home-panels`, and this repo's
`game.css` already carries the same passport-tile grid
(`.home-panels { display: grid; ... }`, `#play-button { grid-column: 1 /
-1; height: 158px; }`) that the reference mockup was built against, so
the daily-split CSS block was ported as-is with no structural changes
needed.

One behavioral difference from the reference clone: in this repo
`#play-button`'s click handler opens an intermediate `daily-hub-screen`
(`src/modes/daily-hub.js`, wired in `src/modes/daily-game.js`) with its
own Pin/Sketch cards, rather than starting a game directly. `setupDailySplit`
does not touch that wiring — it only sets `play.hidden = true` and inserts
the `.daily-split` tile as its sibling, exactly like the mockup. The
daily-hub screen and its code are untouched and simply become unreachable
from the home's hero slot, since the split tile links straight to `/pin`
and `/sketch`, bypassing it — this matches the mockup's intended
behavior and Treatment 1's design (skip the intermediate hub).

No other home element was changed.

## Suite result

`node --test test/*.test.mjs`: 467 tests, 464 pass, 3 fail — the 3 known
sharp failures only (`image-mirror-transcode`, `image-mirror-upload`,
`image-mirror-verify-image`). No home or daily test asserted the old
single-button hero, so none needed updating.

## Confirmation

The default home (no URL flags) renders the Treatment 1 split tile:
`setupDailySplit()` runs unconditionally on load, hides `#play-button`,
and inserts the two-half Pin/Sketch tile with the streak chip in its
place.
