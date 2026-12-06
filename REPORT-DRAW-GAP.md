# Report: Draw loop-gap clarity, Draw/Move toggle rename, Quit removal

Branch `draw-gap-clarity`, based on prod main 50ca941. Commits:
cf2799f (gap clarity, label), 8b945db (Quit removal).

## Part 1: unclosed-gap clarity and forgiving snap

- `#draw-close-path` is now a two-layer SVG treatment: a dark casing
  (`#06101f`, 6px, dashed) under a white dash (`#draw-close-fg`, 2px,
  same dash pattern). Both layers share the same path data in
  `renderPath`, so the dashes stay aligned. This reads as a guide against
  every shipped ink color and against both bright and dark terrain,
  since it no longer carries the player's ink color at all.
- The start marker (`#draw-start-point`) now carries two states, both
  driven from the existing `renderPath` call, no second render loop:
  - `.open` (CSS class) while a stroke is in progress: a gentle pulse
    (scale 1 to 1.25, opacity 1 to .6, 1.4s loop).
  - `.in-range`, added when the current point is within `SNAP_PX` of the
    start (and at least 3 points are down): the dot grows from r=6 to
    r=9 and swaps to a filled-with-ink / white-stroke treatment, so the
    player sees it before lifting.
- `SNAP_PX` raised from 24 to 30.
- The stroke-end close check and the live in-range check both use a new
  pure helper, `finalSegmentDistanceToStart`, added to `draw-stroke.js`:
  distance from the start point to the closest point of the stroke's
  final segment (not just its last sampled point), so a lift mid-motion
  still registers a near miss the player actually saw. Unit-tested
  directly (not just source regex) in `test/draw-interaction.test.mjs`.
- A stroke that ends unclosed but within 2x `SNAP_PX` of the start now
  gets: "So close: join the line back to the glowing start dot to close
  the loop." Farther misses keep the existing "Keep drawing and close
  the loop at the start point."

## Part 2: Resume to Draw

- The Move/Resume toggle's drawing-mode label is now `Draw` (text and
  accessible name), so the pair reads Move / Draw. The Daily hub's
  Resume and the pvp/blackout Resume strings are untouched; they are
  different surfaces, as instructed.
- No other first-run text (the Draw explainer) names this toggle.

## Part 3: remove Quit, X only

- `#draw-quit` is removed from `index.html`'s Draw header, along with
  its CSS rule, its `ui.quit` wiring in `draw-mode.js` (the click
  handler, the three `hidden` toggles across practice/Daily/results
  states), and the now-dead `onQuit` hook in `daily-draw.js`.
- Pin Daily header check: confirmed again, `daily-game.js` and the Pin
  header markup carry no quit control. Pin already matched the target
  behavior; no change was needed there.
- Practice Draw: confirmed it never showed Quit (the element required a
  `dailySession` to even wire a handler) and still does not, since the
  element is gone entirely.
- X exit path: no second save was added. `onQuit` only re-saved the
  in-memory `session` object, which carries no data that is not already
  persisted by the time a player could reach Quit or X: `openDailySketch`
  saves a brand-new session immediately at session start, and every
  completed round saves through `onRound` right after that round's
  reveal finishes (before "Next round" is even clickable). A mid-round
  exit (drawing in progress, not yet submitted) loses nothing under
  either the old Quit or the new X-only path, since neither ever
  captured an unsubmitted stroke. The X handler (`confirmGoHome` in
  `main.js`) was already the only path for this header's exit once Quit
  is gone, and it needed no new save.

## Test results

`node --test test/*.test.mjs`: 377 tests, 374 pass, 3 fail. The 3
failures are the pre-existing sharp image-mirror files
(`image-mirror-transcode.test.mjs`, `image-mirror-upload.test.mjs`,
`image-mirror-verify-image.test.mjs`), unrelated to this work.

`node --check` passed on every changed JS file: `src/game/draw-interaction.js`,
`src/game/draw-stroke.js`, `src/modes/draw-mode.js`,
`src/modes/daily-draw.js`, and the three updated test files.

New or updated tests, all in `test/draw-interaction.test.mjs` unless
noted:
- `final-segment distance finds the closest point of the last segment,
  not just its end` (direct unit test of the pure helper).
- `the toggle label reads Move / Draw, and the snap distance is
  forgiving`.
- `a near miss within twice the snap distance names itself as nearly
  closed`.
- `the closing gap renders as a two-layer dark-cased white dash, never
  ink-colored`.
- `the start marker pulses while open and switches to an in-range state
  near the start`.
- `the Quit button and its handler are gone; the X exit is the only way
  out`.
- Updated the pre-existing close-check and Resume-label regexes in the
  same file to match the new code.
- `test/draw-round-cleanup.test.mjs`: updated the header markup
  assertion to match the Quit-free header.
- `test/daily-streak.test.mjs`: the `onResults` slice used `onQuit:` as
  its end marker; switched to `shareText:`, the field now immediately
  after `onResults`.

## Controls layout measurement

Copied `/tmp/measure-draw-controls.mjs` into this workdir as
`measure-draw-controls.mjs`, retargeted `ROOT` to this workdir, and
changed the forced toggle text from `Resume` to `Draw` (the label this
brief ships). Ran it in the foreground at 390 and 360 px widths:

- 390px: row width 362px, buttons `draw-undo` 48px, `draw-clear` 48px,
  `draw-move` ("Draw") 133px, `draw-submit` ("Submit") 106px. No
  overflow, no text clipping.
- 360px: row width 332px, buttons `draw-undo` 48px, `draw-clear` 48px,
  `draw-move` ("Draw") 116px, `draw-submit` ("Submit") 93px. No
  overflow, no text clipping.

`Draw` is shorter than `Resume`, so the row rebalanced for `Resume` in
main 50ca941 fits it with room to spare at both widths.

## Rules followed

- Commits: `cf2799f` (Part 1 + Part 2) and `8b945db` (Part 3), pushed to
  `github` on this branch.
- No deploy performed; left for the orchestrator.
