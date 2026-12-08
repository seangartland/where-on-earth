# Brief: Post-game Sketch round viewer (round-by-round results + friends' sketches)

## The gap (verified in code, do not re-diagnose)

After a Daily Sketch game, the results screen (showResults in
src/modes/draw-mode.js) renders the five rounds as plain text rows
(name + total). The rows have no tap handlers. There is no way after
the game to:

1. Open a single round and see your drawing against the truth on the
   globe with its score components.
2. See a friend's sketch for a round. The friend-chip viewer
   (mountDrawFriendChips in src/modes/daily-draw-friends.js, fed by
   dailySession.friendRoundSummaries and fetchDrawFriendRound, drawing
   via renderRoundDrawing in draw-mode.js) exists ONLY on the live
   reveal screen during play (mountRoundFriends). Once the player taps
   Next, it is unreachable. The results screen mounts only a totals
   summary (mountDrawFriendSummary via mountTotalsFriends).

## The build

Make the Daily results screen the home of the round viewer:

1. Results round rows become tappable (real buttons) in Daily mode.
   Tapping a round opens a round viewer for that slot:
   - The globe shows the player's stored drawing for the round against
     the target truth, using the existing renderRoundDrawing(targetRef,
     points) path (it frames, draws the stored path, and shows truth).
   - The score components for the round render with the existing
     renderRoundScores.
   - The friend chips for that slot mount with the existing
     mountDrawFriendChips: own chip shows your drawing, tapping a
     friend chip fetches that friend's round (fetchDrawFriendRound)
     and swaps their drawing in, exactly as on the live reveal.
   - A clear Back control returns to the results screen.
2. Reuse the reveal screen's DOM where practical (ui.reveal and its
   friends host) rather than building a parallel viewer; if a separate
   lightweight viewer surface is cleaner, keep its structure parallel
   to the reveal's. Either way: no duplicated chip or drawing logic,
   call the shared functions.
3. Data: the viewer needs the stored round's points. draw-mode's
   results entries are {target, score, slot}; daily-draw.js holds the
   full stored session. Wire the points through the dailySession hooks
   (for example enrich the results entries openDailySketch passes in,
   or add a hook that returns the stored round by slot). Signed-out
   local sessions must work too (their rounds are in the local store).
4. Practice mode results: leave the rows as they are in this change
   (Daily only). Note it in the report.

## Hard constraints

- Opening the viewer, swapping friend chips, and going back must fire
  ZERO session POSTs and no streak, XP, or postcard side effects (the
  2026-12-07 Review bug class: completion side effects must never
  re-fire from a review path). The check harness counts POSTs.
- Do not change the live reveal flow's behavior; mountRoundFriends
  keeps working as it does today.
- The results list keeps its current look; rows gain a tappable
  affordance consistent with the existing design language (chevron or
  row press state, matching nearby patterns).
- Friends who have not played the round follow the existing rules
  (the results filter ruling: only played friends appear; the empty
  line and invite behavior stay as mountDrawFriendChips already
  implements them).

## Tests (ship with the change)

- A test that the Daily results rows are wired to open the viewer with
  the correct slot and stored points (follow the source-extraction
  test style already used in test/draw-mode.test.mjs).
- A test or harness assertion that the review path performs no
  session POST (the repro harness pattern in
  ~/workspace/map-game/woe-sketch-review-build/scripts/repro-sketch-review.mjs
  counts POSTs; mirror that approach in your own capture harness).
- Full suite: node --test test/*.test.mjs; only the 3 pre-existing
  sharp failures acceptable.

## Captures (required in the report)

Build a capture harness (game.local pattern, mocked api) seeding a
completed Daily session WITH one friend who played the same day and a
mocked friend-round endpoint, and capture at 390x844:
1. Results screen with tappable rows.
2. Round viewer: own drawing on the globe with components.
3. After tapping the friend chip: the friend's drawing swapped in.
4. Back on the results screen.
Report the POST count across the whole flow (must be 0).

## Deliverable

Branch results-round-viewer with the change, tests, harness, captures,
and REPORT-RESULTS-VIEWER.md. Commit if git allows; if not, leave the
tree ready and say so.
