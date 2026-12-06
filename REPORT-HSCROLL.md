# Daily hub horizontal-scroll fix

## Offending element and cause

`.daily-hub` and `.daily-hub-placeholder-card` used `width: min(100%, 440px)`
with 14px left and right padding while retaining the default `content-box`
sizing. At a 390px viewport, the hub screen has 14px side padding, leaving a
362px content area. The hub card therefore rendered as 362px plus 28px of
padding, extending to x=406. Its scrolling container measured 420px wide.

The fixed root keeps `document.documentElement.scrollWidth` at 390px, so the
overflow was visible in the hub screen rather than as a wider root document.

## Fix

Added `box-sizing: border-box` to the shared `.daily-hub,
.daily-hub-placeholder-card` rule. The declared width now includes the card
padding. This is scoped to the Daily hub and Sketch placeholder, leaving the
desktop and Pin and Sketch session layouts unchanged.

## Verification

Used headless Chromium at a 390px by 844px viewport with the hub markup and
the production stylesheet. I rendered these hub states:

* neither game played
* Pin played and Sketch unplayed
* both games played

For every state after the fix, `window.innerWidth`,
`document.documentElement.scrollWidth`, and `.daily-hub-screen.scrollWidth`
were all 390px. The hub card right edge was x=376 and an element-bound walk of
the hub card, streak header, and both cards found no element outside the
viewport. Before the fix, `.daily-hub-screen.scrollWidth` was 420px, the hub
card right edge was x=406, and the hub card, streak header, and both cards were
offenders.

`node --test test/*.mjs` was run for the full suite. Pre-existing failures are
documented separately in the commit handoff: the three Sharp image-mirror
tests and the Drake extent-aware-scoring failure pending the Drake drop.
