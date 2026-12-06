# Brief: Draw loop-gap clarity, Draw/Move toggle rename, Quit removal

Workdir: this clone, branch `draw-gap-clarity`, based on prod main
50ca941. Three changes to the Draw surface (Practice Draw and the
Sketch Daily share it), all directed by Sean on 2026-12-06. Zero em
dashes anywhere, including comments and the report.

## Part 1: make the unclosed gap obvious, and forgive tiny gaps

Current mechanics (verified in src/game/draw-interaction.js): a
stroke closes when its last screen point lands within SNAP_PX (24) of
the first point, checked at stroke end (line ~79). The un-drawn
closing segment renders via #draw-close-path (game.css line ~87):
dashed, the player's own ink color, opacity .55, width 2. The start
point is a small static white dot (#draw-start-point, r 6). In play
this is not obvious enough: over satellite imagery a faint dashed
segment in the same color as the drawing reads as part of the
drawing, and the player gets no feedback while drawing about whether
they are in closing range. Sean's asks: make it obvious where the
missing gap is, and if the gap is very small, not visible to the
naked eye, just close it for them.

Do:
1. Closing segment treatment: change #draw-close-path so it cannot be
   mistaken for drawn ink in ANY ink color (pink, orange, gold, blue,
   violet, lime, red are all shipped inks). White dashes with a dark
   casing reads distinct from all of them: for example a two-layer
   treatment or a white dashed stroke with a dark drop-shadow/outline
   effect. Keep it clearly a guide, not a filled shape. It must read
   over bright and dark satellite terrain.
2. Start point feedback: while a stroke is open, the start marker
   pulses gently (CSS animation on the SVG circle is fine). While the
   player is drawing and the current point is within closing range of
   the start, the marker switches to a clear in-range state (larger,
   filled with the ink or a bright success treatment) so the player
   learns that lifting now will close the loop. Wire this from the
   existing pointer-move rendering path (renderPath and friends); do
   not add a second render loop.
3. Forgiving snap: raise SNAP_PX from 24 to 30, and make the
   stroke-end close check use the closest point of the stroke's final
   segment to the start point rather than only the final sampled
   point, so a lift mid-motion still registers the near miss the
   player saw. Keep the at-least-3-points condition.
4. Near-miss message: when a stroke ends unclosed but the end came
   within 2x SNAP_PX of the start, the hint names it as nearly closed
   (wording in the game's voice, e.g. "So close: join the line back
   to the glowing start dot to close the loop."). Far misses keep the
   existing message.

## Part 2: rename the toggle's drawing label from Resume to Draw

In src/game/draw-interaction.js the Move/Resume toggle calls
setMoveLabel('Resume', 'Resume drawing') when leaving draw mode.
Sean finds Draw more intuitive: the pair reads Move / Draw, each
label naming what tapping switches to. Change the label to 'Draw'
and the accessible name to 'Draw'. Check the Draw explainer copy and
any other first-run text that refers to this toggle as Resume and
align it. Do NOT touch the Daily hub's Resume (a different surface)
or any other mode's Resume strings. Update tests that pin the old
label.

## Part 3: remove the Quit button from the Draw header; X only

Sean: the Sketch header carries both a Quit text button and an X;
lose Quit, leave the X. Verified current state: #draw-quit in
index.html (draw header) is shown only during Daily sessions; its
handler saves the session through dailySession.onQuit and then
clicks the home nav. The Pin Daily header has NO Quit (checked:
daily-game.js and the Pin header markup carry no quit control), so
Pin already matches the target behavior and needs no change; say so
in the report.

Do: remove #draw-quit from index.html, its ui wiring and handler in
src/modes/draw-mode.js, and the now-dead onQuit plumbing if nothing
else uses it (check daily-draw.js's onQuit: it only saves the
session). The X exit path must preserve the Quit behavior that
mattered: before exiting a Daily Sketch session via X, the session
is saved (completed rounds are already saved per round; make sure a
mid-round exit does not lose the session record). If the X path
already saves through another route, say so in the report instead of
adding a second save. Practice Draw never showed Quit; confirm it
still does not.

## Verification

- Full suite `node --test test/*.test.mjs`; only acceptable failures
  are the 3 pre-existing sharp image-mirror files. node --check every
  changed JS file.
- New or updated tests: the toggle label is Draw; the snap distance
  and the final-segment close check (extract a pure helper if the
  current inline math is not testable, in the codebase's style); the
  quit button and its handler are gone (source-level assertions are
  the house style for this surface).
- Layout: the controls row was just rebalanced for the longer Resume
  label (main 50ca941); Draw is shorter, so it still fits. Confirm
  with the measurement approach in /tmp/measure-draw-controls.mjs
  (copy it into this workdir and retarget ROOT here): at 390 and 360
  widths with the toggle reading Draw, no button overflows and no
  label clips.
- Run long steps in the foreground; never background a script and
  wait for a notification.

## Rules

- Commit in phases and push to the github remote on this branch. If
  the sandbox blocks .git writes, leave the work in the tree and say
  so in the report.
- No deploy. The orchestrator merges and deploys.

## Deliverable

REPORT-DRAW-GAP.md in this workdir: what changed per part, the Pin
Quit check result, test results, and the controls measurements.
