# Brief for Opus: Fix the post-game Sketch viewing experience, once and for all

Sean's words, 2026-12-08: "I'm shocked at how many times you've failed
on something so easy, please give this to Opus to fix once and for
all." He is right that this has taken too many rounds. Own the whole
problem, not just the named screen.

## What players hit today (verified in code and with real data)

Sketch saves drawings and scores correctly (a longitude-mirror bug in
the stored points was found and fixed earlier tonight, commit fa4a3a9,
and the two existing production sessions were repaired in D1). What is
broken is VIEWING drawings after the fact:

1. The post-game results screen (showResults in src/modes/draw-mode.js)
   lists the five rounds as plain text (name + total). Rows are not
   tappable. There is no round-by-round result view after the game.
2. The friend-sketch viewer (mountDrawFriendChips in
   src/modes/daily-draw-friends.js, fed by friendRoundSummaries and
   fetchDrawFriendRound, drawing through renderRoundDrawing) exists
   ONLY on the live reveal screen during play (mountRoundFriends in
   draw-mode.js). Once the player taps Next it is unreachable. The
   results screen mounts only a totals summary
   (mountDrawFriendSummary). So the friends compare experience Sean
   designed (your drawing against the truth, friends as chips, tap a
   chip to swap their drawing in) cannot be used after the game.
3. The Passport Sketch gallery (src/meta/daily-sketch-gallery.js)
   renders each round as a small tile whose viewport unions the true
   outline and the player's drawing. For rounds the player missed by a
   lot, both shapes shrink to specks and the tile reads as empty.
   Players experience this as "I can't see my sketches."

## Your job

A. Build the post-game round viewer on the results screen:
   - Daily results rows become tappable buttons. Tapping a round opens
     a viewer for that slot: the globe shows the player's stored
     drawing against the target truth via the existing
     renderRoundDrawing, the round's score components render via
     renderRoundScores, and the friend chips for that slot mount via
     mountDrawFriendChips (own chip = your drawing; friend chip =
     fetch and swap theirs). A clear Back control returns to results.
   - Reuse the reveal screen's DOM and shared functions; do not fork
     the chip or drawing logic.
   - The viewer needs the stored round's points: wire them from
     daily-draw.js's session through the dailySession hooks (results
     entries currently carry {target, score, slot} only). Signed-out
     local sessions must work too.
   - HARD CONSTRAINT: opening the viewer, swapping chips, and going
     back fire ZERO session POSTs and no streak, XP, or postcard side
     effects. A previous Review bug re-fired completion effects; that
     class of bug must not come back. Count POSTs in your harness.
   - Practice results rows: leave unchanged, note it in the report.

B. Fix the gallery's far-miss framing so every tile is readable:
   - Judge the right treatment yourself and implement it. The tile's
     job is a keepsake: your drawing against the true outline. A
     reasonable shape: frame the tile so BOTH shapes are legible, for
     example by fitting the target outline at a readable scale and
     placing the drawing in the same projection when it falls inside
     or near the frame, with an honest visual cue when the drawing
     landed far away (it should still be visible somewhere in the
     tile, not clipped into nothing). Whatever you choose, a round
     drawn on another continent must produce a tile where a viewer
     can see both the truth shape and that a drawing exists and
     roughly what it looks like. No silent empty tiles.
   - Keep the change inside the gallery module and its tests.

C. Audit every surface that renders a stored drawing, end to end,
   with realistic data, and fix anything else in this class:
   - Live reveal friend chips (must keep working, unchanged behavior).
   - Results totals friends summary (mountDrawFriendSummary).
   - Daily hub Review opening a completed day (verified working
     tonight with real production data; confirm your changes do not
     regress it).
   - Friend profile / other players' Sketch views if any exist.
   List each surface in the report with a verdict: works / fixed here /
   still broken and why.

## Acceptance (all required)

- Capture harness (game.local pattern, mocked api.where-on.earth)
  seeding: a completed Daily session for the player (5 rounds, real
  stored points, at least one near round and one far miss), plus one
  friend who played the same day with a mocked friend-round endpoint.
- Captures at 390x844: (1) results with tappable rows; (2) round
  viewer, own drawing; (3) friend chip tapped, friend drawing swapped
  in; (4) back at results; (5) Passport gallery showing the same day
  with the far-miss round's tile legible.
- POST count across the whole review flow: 0, stated in the report.
- Full suite: node --test test/*.test.mjs, only the 3 pre-existing
  sharp failures acceptable. New behavior gets tests.
- Run capture scripts in the FOREGROUND of your session, never as
  background tasks you wait on.

## Deliverable

Branch results-round-viewer with the changes, tests, harness,
captures, and REPORT-RESULTS-VIEWER.md (include the surface audit
table and the POST count). Commit if git allows.
