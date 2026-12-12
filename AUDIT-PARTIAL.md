# Audit of the dead Sol partial (attempt 2), against BRIEF-ALL-SKETCHES-2.md

Auditor: Opus resume lane, 2026-12-12. Method: read the full uncommitted partial
diff (14 tracked files), the two untracked files (src/game/draw-projection.js,
test/all-sketches-correction.test.mjs), and the three PARTIAL-OVERLAP files
diffed against their 5942e80 base, then read the surrounding current code
(draw-mode.js, draw-interaction.js, daily-draw-friends.js,
draw-reveal-sequence.js, draw-reveal-framing.js, reveal.js safeStrip /
frameRevealCap / revealStrip / clearReveal, scene.js projectToScreen, worker
friends.js and progression.js, sheet.js Customize). No tests had been run by
the partial; none were run for this audit.

## Reconciliation done before the audit

The worktree was at 8f5c5d8; main is at 95b616b. The partial's tracked diff
was saved as a patch, the tree restored, a branch `all-sketches-2` created at
95b616b, and the patch applied with `git apply --3way`: all 14 files applied
cleanly. The three overlap files were diffed against 5942e80 and applied as
patches onto main's versions: game.css applied whole (hunks offset only);
friends.js and sheet.js applied every hunk except the import line, where main
had also changed the import (pruneCutoffDate/stripSketchPoints and
loading-skeleton); those two import lines were merged by hand. Main's newer
work (Passport skeleton, friends false 0, gallery cut, prune, Daily middle
screen removal, Small Extents / Extent practice removal) is untouched. The
partial never touched the past-day Sketch gallery (no gallery reference in
the diff), so the 6a0936f cut needs no reconciliation and stays removed.

## Per defect group

### 1. Crash on removed result ids
- Did: removed #draw-result-who-name and #draw-result-who-score from index.html
  and from draw-mode.js together; kept #draw-result-score and #draw-result-xp;
  added a structural test that every `getElementById('...')` in draw-mode.js
  exists in index.html.
- Verdict: SOUND for the crash. Gaps: the test covers draw-mode.js only, not
  draw-interaction.js (which now reads the new #draw-stored-paths) nor the
  `.draw-result-card` querySelector; XP stays in the header meta but the meta
  is a vertical grid, so the header is two lines when XP shows, not one slim
  line.
- Keep: markup and id cleanup. Add: extend the id test to draw-interaction.js
  and the card selector; make the meta one row (streak · XP).

### 2. Far side culling
- Did: new draw-projection.js `facingPathData` splits a path into visible runs
  at the limb and returns '' when fully hidden; multi-drawing and the single
  stored path use it; seal tags skip when their anchor is not facing.
- Verdict: PARTLY SOUND. The run splitting is right, but (a) a closed ring
  loses its closing edge and its wrap-around join (old stored path drew `Z`),
  so a fully facing stored drawing renders open; (b) refreshStoredDrawings
  rebuilds every path and tag element from scratch on every frame (DOM churn
  60 times a second, against the "dispose properly" rule); (c) the live
  completed stroke in draw / draw-reveal (the antipodal-spin case the brief
  names) still projects unculled, so the two paths do not share the culled
  projection; (d) `projectStored` is now dead code; (e) the stored path's start
  dot is no longer placed.
- Redo: one ring projector in draw-projection.js (closed, wrap-aware) used by
  the stored path, the multi-drawing layer, and the completed live stroke;
  elements built once per paint and only their attributes updated per frame.

### 3. Framing
- Did: `solveDrawingsRevealPlan` combines truth plus every drawing cap; fits
  -> frame all; else frame the truth cap alone, centered on truth. Selecting a
  friend reframes through `frameDrawingReveal` (antipodal sequence when
  needed); default all-view uses `frameRevealCap` with a results strip.
- Verdict: PARTLY SOUND. N-cap fit and truth-centering are correct. Defects:
  (a) two camera owners: showResultRound first frames the own drawing through
  renderRoundDrawing (which may start an antipodal sequence), then the chips'
  all-view calls frameRevealCap without cancelling that sequence, whose timers
  later re-frame over it; (b) that first own-round framing uses the default
  revealStrip (reveal header geometry), not the results strip; (c) cannot-fit
  frames bare truth instead of truth plus what honestly fits around truth;
  (d) when friend rounds finish loading while a friend is selected, paintAll
  restarts that friend's camera sequence mid-flight.
- Redo: a single results camera owner (cancel any running sequence before a
  plain frame), results strip on every results framing, truth-centered cap
  grown to include the drawings that fit, repaint without reframing when the
  late load does not change the framed set.

### 4. Async race
- Did: draw-mode bumps a `roundFriendsGeneration` on every round switch and
  checks it when friend summaries arrive; the chips widget loads every played
  friend's round with a generation and `destroyed` guard, and destroy() bumps
  both.
- Verdict: PARTLY SOUND. loadAll and the summary mount are guarded. `pick()`
  is not: a chip fetch that resolves after destroy() still paints the old
  round's drawing into the new round. The only "race test" is a regex over the
  source, not behavior.
- Keep: generation guards. Add: destroyed guard in pick; a behavioral race test
  (switch rounds mid-fetch, assert nothing stale paints).

### 5. Seal tags on the globe
- Did: a circle plus initials per drawing at its first vertex, seal colour,
  contrast text colour, quiet/selected classes, culled when not facing,
  re-projected each frame.
- Verdict: PARTLY SOUND. Built and culled, but rebuilt every frame (see 2),
  painted in people order so a quiet drawing can cover the selected one, and
  the player's own tag reads "Y" (the chip placeholder) instead of their seal
  initials.
- Redo: within the shared layer rewrite; selected painted last; own initials
  from the signed-in seal.

### 6. Identity model
- Did: 12-disc palette (navy, burgundy, forest, charcoal plus 8 bright);
  migration `migrateSealIdentity` (explicit `discChosen` > non-default disc >
  non-pink legacy ink > FNV hash of account id) on every worker read surface
  (progressionProfile, Sketch friends, friend round, Pin friends, friends
  list); Customize Ink tab removed, picking a disc sets discChosen; WCAG
  contrast helper in avatar.js; chips get --seal-text; draw-ink.js reads seal
  discs.
- Verdict: MIXED.
  - SOUND: the migration precedence (raw columns, never normalizeOutlineId),
    the discChosen flag so an explicit navy pick survives, validateSeal
    accepting the wider palette, the Ink tab removal, the contrast math
    (crossover sqrt(0.0525) - 0.05).
  - UNSOUND: the palette is defined twice (worker SEAL_DISC_COLORS and client
    SEAL_DISCS hex lists) and a third time as hardcoded Customize entries,
    against "one centralized definition"; the hash default can land on navy or
    charcoal, unreadable as a line on the dark globe; the player's own line
    colour reads a localStorage mirror that syncDrawInk only writes when
    Customize opens or saves, so a signed-in player who never opens Customize
    keeps the default; the signed-out default became navy (dark on dark);
    friend-round builds identity with a full progressionProfile per request
    (achievements, community percentages, xp summary) where one loadout row is
    enough; avatar initials switched from cream to pure white on every dark
    disc, changing every existing seal's look instead of only flipping on
    bright discs; createDrawInkAssigner, DRAW_INKS consumers, isOutlineOwned,
    and the outlineId handling in the chips are left as orphans.
- Redo: one palette module shared by client and worker; Customize Disc built
  from it; bright-only hash default; own colour wired from the signed-in
  profile at load; light friend-round identity query; contrast helper takes
  the surface's light/dark pair; orphans removed.

### 7. Declutter
- Did: header "Sketch · total" with streak and XP right; pills scores only;
  results card components as one line "Location · Shape · Size"; "Friends this
  round · tap to compare" not rendered when ranked; card-corner score removed;
  CSS slimmed header and pills; resultsStrip = safeStrip(pills row, card).
- Verdict: PARTLY SOUND. Header/pills/components/label/corner cuts are right.
  Gaps: the stored-round "% similarity" caption was also stripped from the
  live reveal card (brief: live reveal unchanged, results card only); Share
  and All rounds not slimmed; the results strip from the pills row is correct
  (pills are the lowest top chrome) but is not used for the own-round framing;
  Pin results cuts not attempted; no measured strip height.
- Keep: the cuts. Add: restore live reveal caption, slim actions, results
  strip everywhere, Pin cuts via shared components, real-layout measurement.

### 8. Tests
- Did: 6 tests in test/all-sketches-correction.test.mjs (element ids,
  far-side split, N-cap fit and truth-centered, migration four cases plus
  explicit navy, contrast boundary at #747474 / #767676, structural greps);
  updated stale assertions in sketch-results-screen, customize-build,
  customize-seal-sections, worker friends and progression tests. The worker
  friends test also gained migration 0014 in its fixture and an og-v4 image
  assertion, which are pre-existing staleness fixes outside this brief.
- Verdict: PARTLY SOUND. Missing: highlight state logic, behavioral async race,
  wrap-around ring culling, no-ink structural beyond a regex, Pin cuts. No
  suite was ever run, so no counts exist.
- Baseline: re-verify the 2 known draw-mode.test.mjs failures on untouched
  95b616b in a separate clean worktree before claiming them.
