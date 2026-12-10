# Pack placement settled-page fix

## Diagnosis

The reported frame is caused by the placement flow measuring and drawing while
the Passport is changing from cover to postcards. `openPackPlacement` called
`openPassportPage('postcards', false)` and immediately started
`playPackPlacement`. Every `.pp-page` has a 220 ms `translateX` transition.
During that interval the cover and paper can both be composited and the
Passport screen's navy background is exposed. This accounts for the observed
paper/cover split.

The placement code then reads `scroller.getBoundingClientRect()` and slot
rectangles for its hover and landing positions. Those reads were therefore
allowed to see the sliding page. The placement layer is also appended inside
that transformed page, so a mid-transition measurement is especially unsafe
on Safari.

No code writes `scrollLeft` or a lasting page transform. The placement code
writes only `scrollTop`, and its final action recalculates that value for the
last card. Consequently, source inspection does not support a separate
persistent-displacement mechanism. Without a browser rendering interruption,
the old CSS transition settles to the normal active-page position; the bad
measurements can still make the placement animation visibly wrong.

## Change

`openPackPlacement` now adds `pp-pack-placement` before opening Postcards.
The scoped CSS rule disables `.pp-page` transitions for that short flow, so
the browser's first paint and every placement measurement use the full-width,
settled dex at 390 px. The marker is removed only from the placement `onEnd`
callback, after `playPackPlacement` has performed its existing final scroll to
the last card. That callback is shared by normal completion, second-tap skip,
Skip, Escape, and reduced-motion completion. Normal Passport page transitions
resume immediately afterward.

Changed files:

- `src/meta/passport.js`
- `src/styles/game.css`
- `test/pack-placement-settled-page.test.mjs`

## Verification

Focused automated checks passed: 4 tests total.

```text
node --test test/pack-placement-settled-page.test.mjs test/pack-passport-action.test.mjs
# pass 4, fail 0
```

The new test contracts the ordering of the marker and Postcards activation,
the no-transition CSS rule, and marker removal before focus returns. The
existing placement implementation retains its final `scrollTop =
scrollTarget(last)` behavior, so skip paths end on the last card using the
same settled page.

I also attempted the existing real-build capture at 390 by 844:

```text
ROOT=/mnt/external/woe-chop-fix-build node shots/pack-placement/capture.mjs pack-place-fix 844
```

It cannot run in this environment because its Playwright import and Chromium
binary are hard-coded under `/home/hatch`, which are absent. Thus no real
browser or iPhone Safari capture was produced here. The focused contract test
cannot express Safari's compositor behavior or actual touch timing. Sean's
iPhone remains the final device check.
