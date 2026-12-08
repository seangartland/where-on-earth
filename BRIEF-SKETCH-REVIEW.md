# Brief: fix the Daily Sketch Review button (flashes empty globe, bounces to hub)

Workdir: this clone, branch `sketch-review-fix`, from current
prod main. Zero em dashes anywhere, including code comments
and UI copy.

## The bug (Sean's field report, 2026-12-07 19:54 PT)

On the Daily hub, the Sketch card for a completed day shows
a Review button. Tapping it hides the hub, shows the bare
globe with no UI containers for a split second, then returns
to the Daily hub. The review never opens. Pin's Review works
(it has its own reviewPin path); Sketch's Review is the same
call as Play and Resume: openSketch in src/modes/daily-hub.js
calls openDailySketch in src/modes/daily-draw.js, whose catch
in the hub unhides the hub screen, which matches the bounce.

## Reproduce first, with Sean's real data shape

Sean completed today's Sketch (5 rounds, total 3,883). His
production server row stores rounds as objects with keys
{slot, points, location, shape, size, total} (points is the
drawing point list). The local store shape may differ;
check both. Build a harness reproduction: seed a completed
session in those shapes, open the Daily hub, tap the Sketch
Review button, and capture the actual error and behavior.
Do not guess the cause before the reproduction names it.

Suspects to check, in order, once reproducing:
- openDailySketch maps stored rounds into startDailyDrawSession
  results as {target, score: round.score || round, slot} and
  drops the drawing points; the results path may need them.
- The stored round has no nested score object; some consumer
  may expect score.total or components in another shape.
- The complete path in draw-mode may take a branch the play
  path never takes (immediate results), with its own defect.

## The fix

Minimal, at the defect. After the fix, tapping Review on a
completed Sketch day opens the day's results properly: all
five rounds with their drawings and scores, the friends
section behaving as it does at natural completion, and a way
back to the hub. A completed day must NOT be replayable or
re-saved as a side effect of reviewing (no duplicate streak,
XP, postcard, or session writes from a review open; check
what the current complete path triggers and guard what
should not refire).

Add a regression test that drives the real openDailySketch
with a completed stored session in the production shape and
asserts the results state is reached without throwing. Full
suite: only the 3 pre-existing sharp failures acceptable.

Verify with the game.local Playwright harness (pattern in
sibling workdirs): captures of the hub with the Review
button and of the opened review at 390x844, run in the
foreground. If Chromium will not run in your sandbox, leave
the harness ready and say so; the check-back runs it.

Deliverables: the fix committed in phases on this branch and
pushed (if the sandbox blocks git writes, leave the tree
complete and say so), plus REPORT-SKETCH-REVIEW.md naming
the root cause, the evidence, the fix, and the guard against
re-firing completion side effects. Do not merge or deploy;
the check-back does that.
