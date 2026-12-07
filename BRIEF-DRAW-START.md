# Brief: Draw rounds start in Move state, controls up

Workdir: this clone, branch `draw-start-move`, based on current
prod main. Sean directed this on 2026-12-06: a Draw round (Sketch
Daily and Practice Draw share this round start) should open in the
Move state, because the player's first job is almost always finding
the place on the globe before drawing anything. Zero em dashes
anywhere, including comments and the report.

## Current flow (verified in src/game/draw-interaction.js)

beginDrawInteraction opens each round in a limbo state: drawInk is
false (so the globe can be dragged; viewInputLocked in
src/core/state.js only locks when drawInk is true), the controls
row is hidden, and a single large gold Draw button (#draw-start in
index.html) floats as the only action. Tapping it enters ink mode,
shows the controls, and sets the hint to "Draw one closed loop."
The opening hint for the limbo state is "Position the globe, then
tap Draw." So the player can already reposition first, but only
through an extra mode with its own button, and the full controls
(including the Move/Draw toggle) stay hidden until they commit to
drawing. Sean's read: the round effectively starts in Draw.

## The change

1. beginDrawInteraction opens the round with the controls visible
   and the toggle in the Move state: drawInk false, the toggle
   labeled Draw (setMoveLabel('Draw', 'Draw')), the globe free to
   drag and pinch, and the hint reading "Position the globe, then
   tap Draw." (the copy already in the codebase for this state).
   Undo, Clear, and Submit start disabled exactly as syncButtons
   already leaves them with no stroke in progress.
2. Remove the limbo: the #draw-start button leaves index.html, its
   ui.draw wiring and click handler leave draw-interaction.js, and
   any CSS for .draw-start that nothing else uses goes with it.
   Nothing else may reference #draw-start afterward (grep to prove
   it, including tests and the explainer markup).
3. Tapping the toggle (now the way into ink) behaves exactly as the
   old Draw button did: drawInk true, view input locks, the toggle
   relabels to Move, the hint becomes "Draw one closed loop."
   Toggling back returns to Move with the existing behavior.
4. The first-time explainer still gates the first session as today;
   its copy stays accurate (check any line that describes tapping a
   Draw button to begin; if a line names the removed button, reword
   it to the toggle in the game's voice).
5. clear() after a finished or cleared shape: the player returns to
   the same start-of-round state (Move, controls up, the position
   hint) rather than to ink mode. Check what clear() does today with
   the message surfaces and align both message elements.

Out of scope: the reveal flow, scoring, the resume of a stored
session's completed rounds, and the Daily hub. A resumed Sketch
session's next unplayed round also starts in Move, since it flows
through beginDrawInteraction.

## Verification

- Full suite `node --test test/*.test.mjs`; only acceptable failures
  are the 3 pre-existing sharp image-mirror files. node --check
  changed JS.
- Tests: update any test pinning #draw-start or the limbo flow;
  add or extend a source-level test (house style for this surface)
  asserting beginDrawInteraction shows the controls with the toggle
  labeled Draw and drawInk false.
- Controls row measurement: the row is unchanged in composition, but
  re-run the /tmp/measure-draw-controls.mjs approach retargeted here
  at 390 and 360 to confirm no overflow with the controls visible at
  round start.
- Run long steps in the foreground. Commit in phases and push to
  the github remote; if the sandbox blocks .git writes, leave the
  work in the tree and say so. No deploy.

## Deliverable

REPORT-DRAW-START.md in this workdir: what changed, the grep proof
that #draw-start is fully gone, explainer copy outcome, test and
measurement results.
