# All sketches, correction build: report (Opus resume lane, 2026-12-12)

Brief: BRIEF-ALL-SKETCHES-2.md (with BRIEF-ALL-SKETCHES.md), resumed per
RESUME-BRIEF.md and its AMENDMENT. Not pushed, not deployed.

## Where the work is and how it was reconciled

- Branch `all-sketches-2` in this worktree, based on current main **95b616b**.
  Commits, oldest first:
  - 256e7e7 bank the dead Sol partial on 95b616b, with AUDIT-PARTIAL.md and STATE-ALL-SKETCHES.md (committed before any test run)
  - 1722bce identity colour (group 6)
  - 080f1c6 results globe: all drawings, culling, framing, race, Sketch declutter (groups 2, 3, 4, 5, 7)
  - 6387760 Pin results headline (group 7, Pin)
  - 36f6fbc tests (group 8)
  - 5b22fdc results header box fix plus the strip measurement harness
  - 062a45c Pin friend medallion contrast
- Reconciliation method: the worktree started detached at 8f5c5d8 with the
  partial overlaid uncommitted. I saved the partial's tracked diff as a patch,
  restored the tree, created the branch at 95b616b, and applied the patch with
  `git apply --3way`. All 14 files applied cleanly. The three PARTIAL-OVERLAP
  files were diffed against their 5942e80 base and applied as patches onto
  main's current versions. game.css applied whole (offsets only). friends.js
  and sheet.js applied every hunk except their import lines, which main had
  also changed (pruneCutoffDate / stripSketchPoints, loading-skeleton); I
  merged those two lines by hand. No PARTIAL-OVERLAP file was copied over
  main. Main's 9e8e2b5, 9c157f2 and 95b616b changes to src/main.js,
  draw-mode.js, game.css and index.html are intact: the Daily middle screen
  stays removed, Small Extents and Extent locations stay removed.
- Past-day Sketch gallery: the partial never touched it (no gallery reference
  anywhere in its diff), and this build adds none, so the 6a0936f cut stands
  as is. Nothing needed reconciling.
- PARTIAL-OVERLAP/ is deleted: all of its all-sketches intent is merged.
- AUDIT-PARTIAL.md says, per defect group, what the partial did, whether it
  was sound, and what was kept or redone.

## What changed, per defect group

### 1. Crash on removed ids
- #draw-result-who-name and #draw-result-who-score are gone from index.html
  and from draw-mode.js together. #draw-result-score and #draw-result-xp stay.
- Structural test: every `getElementById` id read by draw-mode.js **and**
  draw-interaction.js exists in index.html, plus the `.draw-result-card`
  selector.
- XP: kept, in the header's right side next to the streak, one row
  (`.draw-results-meta` is now a flex row: "7 day streak  +62 XP").

### 2. Far side
- One culled projection, `src/game/draw-projection.js` `facingPathData`. It
  splits a path at the limb, returns '' for a drawing entirely on the far
  side, keeps `Z` on a fully visible closed ring, and on a ring cut at the
  limb starts just after a hidden point so the run crossing the ring's
  start/end stays one piece (the partial lost the closing edge and split that
  run in two).
- Every globe line uses it: the results layers, the single stored or friend
  drawing (`renderStoredDrawPath`), and the player's own completed live
  stroke in draw and draw-reveal (so the antipodal spin no longer paints the
  stroke through the globe). The stroke being drawn is not culled: input is
  locked to the visible face while drawing.
- Start dot hides when its point is behind the globe. A cut ring gets class
  `is-cut`, which drops its fill so open runs never paint wedges.

### 3. Framing and camera flow
`solveDrawingsRevealPlan` (draw-reveal-framing.js) is the N-cap solver. It
folds truth plus every drawing cap with the same `combinedBoundingCap` the
single reveal uses. If the result plus 4 degrees padding fits in 84 degrees,
the plan is `fit-all` and frames that cap. Otherwise it is `truth-centered`:
the centre is the truth cap's centre (not the combined centre clamped), and
the radius grows only to the drawings whose far edge, measured from truth,
fits in 84 degrees. The rest are listed out of `framed` and are reached by
selecting their chip.

Camera flow on the results screen (one camera owner per transition):
1. Open a round (`showResultRound`): clearReveal, truth outline once, then
   your drawing alone through `renderAllRoundDrawings`. A lone drawing frames
   through `frameDrawingReveal`: `drawRevealPlan` decides, and a
   near-antipodal one runs the existing antipodal sequence
   (draw-reveal-sequence.js), exactly as before.
2. Friends' rounds arrive (chips `loadAll`): if You is still selected and no
   pick is loading, repaint all layers and reframe the all-view.
   `cancelDrawRevealSequence()` runs first, so a sequence from step 1 can
   never re-frame over it, then one `frameRevealCap` with the N-cap plan.
   If a friend is selected, the late drawings are painted quiet with
   **no** camera move.
3. Tap a friend chip: highlight moves, the score card follows, and the
   camera frames truth plus that drawing through `frameDrawingReveal`, which
   runs the antipodal sequence when needed. The sequence's own `start()`
   cancels any previous sequence. No `frameRevealCap` call follows it.
4. Tap the same chip again, or You: back to step 2's all-view (reframed).
- Every results framing passes `resultsStrip()` = `safeStrip(round pills,
  results card)`. Before this build, results framing passed no strip and fell
  back to `revealStrip()`, which is reveal-screen geometry, not the results
  chrome (see measurements).
- The live reveal during play is unchanged: it still swaps one drawing per
  chip through `renderRoundDrawing`.

### 4. Async race
- Chips widget: `destroyed` flag set by `destroy()`. `loadAll` and `pick` both
  return without painting, scoring or re-rendering when a fetch resolves
  after destroy (the partial guarded `loadAll` only).
- draw-mode: `roundFriendsGeneration` bumps on every round switch, results
  reset and practice start; friend summaries for an old generation are
  dropped.
- Only friends who drew this round's target are fetched (`drawFriendRows`
  pairs by target), each once per round. A pick reuses a loaded round, and a
  round fetched by a pick is kept, so it is painted (the partial dropped a
  picked friend's drawing if `loadAll` had not finished).
- Behavioral tests: destroy mid-load, and a pick resolving after destroy,
  paint and score nothing.

### 5. Seal tags on the globe
- Each drawing has a small round tag at its first vertex: disc in the
  player's seal colour, initials in contrast text. Your tag carries your seal
  initials (mirrored from your profile), not the chip's "Y" placeholder;
  signed out it reads "Y".
- Quiet or bright with the selection (radius 10 or 12, quiet opacity .55).
  Hidden when the vertex is behind the globe. Re-projected every frame with
  the paths.
- Nodes are built once per paint (`renderStoredDrawPaths`) and only moved per
  frame; they are disposed on every repaint, round change, clear and
  `endDrawInteraction`. The selected layer is painted last, and all tags sit
  above all lines.

### 6. Identity model
- **One palette**: `src/account/seal-palette.js` holds the 12 discs (navy
  #1e4e9c, burgundy #7a2230, forest #1f4d3a, charcoal #2b2f36 unchanged, plus
  pink, orange, gold, blue, violet, lime, red, cyan), the bright subset, the
  legacy ink map, the stable default, and the contrast helper. avatar.js
  re-exports it as SEAL_DISCS. The worker imports it directly
  (`account-worker/src/progression.js` imports `../../src/account/seal-palette.js`,
  the same pattern sync.js already uses for merge.js). Customize > Seal > Disc
  is generated from it. No other copy of the hex list remains (tested).
- **Ink tab removed** from Customize (tabs: Seal, Titles, Banners). DRAW_INKS,
  isOutlineOwned, createDrawInkAssigner and the chips' outlineId handling are
  deleted.
- **Own line colour**: `drawInkColor()` reads the signed-in seal mirrored in
  localStorage `woe-draw-seal` ({ disc, initials }). It is written on every
  own-profile load (`progression()` in src/account/friends.js, used by the
  Passport and the Pin results), on Customize open and on each Customize save
  (from the saved draft; the partial wrote the stale pre-save loadout).
  Opening a Daily Sketch fetches the profile once if the device has no mirror.
  Sign-out clears it. **Signed-out default: pink** (#FF4D8D), the colour every
  player drew in before; the partial's navy is unreadable on the dark globe.
- **Contrast**: `contrastTextColor(background, light, dark)` picks whichever
  candidate has the higher WCAG contrast ratio. Chips and globe tags use
  white/black. Seal initials (renderAvatar) and the Pin friend medallion use
  cream #f6edd8 / dark #21152f, so the existing dark seals keep their cream
  letters and only bright discs flip dark (the partial turned every seal's
  letters pure white).
- Dark discs used as a sketch line get a light halo so they read on the dark
  globe.

**Migration rule as implemented** (`migrateSealIdentity`, raw columns, never
normalizeOutlineId):
1. disc valid and (`discChosen` true, set by any Customize disc pick, or disc
   is not navy): keep the disc. So a non-default disc wins, and an explicit
   navy pick survives.
2. else outline_id is a non-pink legacy ink: that ink's disc.
3. else a stable default: FNV-1a hash of the account id over the 8 bright
   discs only (never the dark four; never everyone pink).
It is derived on every read, not written back. When the player saves in
Customize, the shown (derived) disc is what gets saved, so the result is
the same before and after. `identitySeal` then validates the seal as
before, and keeps the migrated disc even when the rest of a stored seal
falls back to the default.

**Surfaces that render a friend, and where the colour comes from:**
- Worker, all through `identitySeal`:
  - Pin friends (`pins`, PINS_SQL)
  - Sketch friends list (`getDailyDrawFriends`)
  - Sketch friend round (`friendSeal`, one loadout row; the partial ran a full progressionProfile per request)
  - friends list (`listFriends`)
  - own and friend profile (`progressionProfile`, used by `/v1/progression` and `/v1/progression/friend`)
  - the old `outlineId` is gone from both Sketch payloads.
- Client:
  - Sketch chips, live reveal and results (`friendDrawInkColor`: seal disc, else the same stable default for the friend id)
  - the "+N more" sheet rows (ring)
  - the results globe lines and seal tags
  - Pin friend pins (`daily-friends.js` disc colour; medallion text now by contrast)
  - friends list, friend profile, Passport cover and friends page, Daily recap identities, level-up seal (all `renderAvatar` of the migrated loadout)

### 7. Declutter
- Sketch header: one slim line, "Sketch · 4,225" left, streak and XP right, X
  at the corner. No date line, no "Score", no "/ 5,000", no giant number.
  Header 52px (it was 94px). I also fixed a defect of my own on the way: the
  header was content-box, so it measured 60px and the pills overlapped it by
  4px. It is now border-box.
- Round pills: scores only, the selected one ringed.
- Results card: one quiet line "Location 998 · Shape 812 · Size 836". No
  three cards, no "% similarity", no `<small>`; the text is not rendered at
  all, not hidden with CSS. The live reveal card keeps its captions, through
  a `compact` flag on the shared `renderRoundScores` (the partial also
  stripped them from the live reveal).
- "Friends this round · tap to compare" is not rendered on the results card.
  The live reveal keeps its title.
- Card-corner selected score: gone (the highlighted chip carries it).
- Share result and All rounds: 40px (were 48px), from one shared rule.
- Framing strip: from real rects, top = the round pills row (the lowest top
  chrome, under the header), bottom = the card.
- **Pin results got**:
  - the same slim headline through one shared `.result-line` rule set:
    "Pin · 4,225" left, streak right.
  - the injected "TODAY'S RESULT" title is removed, along with the "Score"
    label and the giant number.
  - the Share action at 40px through the same shared rule.
- **Pin, no analogue, named individually**:
  - round pills: Pin has a round-by-round list, not pills
  - the components line: a Pin round has no Location/Shape/Size
  - the card-corner score
  - the tap-to-compare label: Pin's "Friends today" heading carries a count
    and is the list's only label, so it stays
  - XP beside the streak: Pin's XP is the expandable award widget with a
    bar, not a pill, so it keeps its own row
  - the globe strip: the Pin results card covers the screen; there is no
    globe strip to win back.

## Strip measurements (390x844)

Method: `scripts/measure-results-strip.mjs <repo> before|after`. It loads that
tree's real index.html and CSS in headless Chromium at 390x844 (scripts
stripped, so no WebGL), fills the results screen with the markup that
version renders for the same day (5 rounds, streak, +XP, three friends), and
reads `getBoundingClientRect`. "Before" ran on a clean checkout of 95b616b,
"after" on this branch. Visible strip = card top minus the lowest top chrome
bottom.

| | before (95b616b) | after |
|---|---|---|
| header | 10 to 104 (94px) | 10 to 62 (52px) |
| round pills | 128 to 168 (40px) | 70 to 104 (34px) |
| results card | 562 to 830 (268px) | 649 to 834 (185px) |
| **visible globe strip** | **394px** | **545px (+151px)** |
| camera strip | 106 to 506 (400px), `revealStrip()` constants, ignored the results chrome | 122 to 631 (509px), `safeStrip(pills, card)` |

Contributions to the +151px (measured unless marked):
- **Top chrome, +64px**: the pills' bottom moved from 168 to 104. Header -42,
  pills -6, header-to-pills gap -16.
- **Card, +87px**: the card's top moved from 562 to 649. Height -83, bottom
  inset 14 to 10 (-4).
- Card height -83, split by CSS arithmetic (derived, not measured per
  element): actions 48 to 40 (-8), actions margin 10 to 8 (-2), card padding
  12 to 10 top and bottom (-4). The remaining -69 is the three component
  cards collapsing to one line plus the removed name/score row.

The target was about 175px; the honest number is 151px. The camera now
really gets the bigger strip: on main the results framing used reveal-screen
constants, so it centred drawings in y 106 to 506 while the actual gap was
168 to 562 (partly under the pills). Now it frames into 122 to 631, from the
live rects.

## Tests

Every touched suite was run one file at a time, `node --test
--test-concurrency=1 <file>`; the full parallel client suite was not run. The
amendment's named suites are all included. I also ran the other suites that
read the modules this change touched (draw-ink.js, draw-interaction.js,
sheet.js, avatar.js, daily-game.js, pin.js, account/friends.js), each
serially, because the ban is on the parallel run. Final run on HEAD 5b22fdc
(the three suites pin.js touches were re-run on 062a45c: all pass).

| suite | result |
|---|---|
| test/all-sketches-correction.test.mjs (new) | 25/25 pass |
| test/sketch-results-screen.test.mjs | 18/18 pass |
| test/draw-mode.test.mjs | 17/19, the 2 baseline failures |
| test/customize-build.test.mjs | 3/3 |
| test/customize-seal-sections.test.mjs | 7/7 |
| test/daily-direct-launch.test.mjs | 6/6 |
| test/draw-round-cleanup.test.mjs | 3/3 |
| test/daily-draw-friends.test.mjs | 6/6 |
| test/draw-ink.test.mjs | 3/3 |
| test/draw-interaction.test.mjs | 20/20 |
| test/sketch-repeat.test.mjs | 7/11, the 4 baseline failures |
| account-worker/test/friends.test.mjs | 24/24 |
| account-worker/test/progression.test.mjs | 9/9 |
| achievements-page-wiring 6/6, avatar-topper 2/2, banner-treatments 1/1, customize-passport-path 2/2, daily-draw-contract 2/2, friend-queue 5/5, friends-data 3/3, passport-loading 7/7, profile-flow 4/4, pwa-signin-prompt 7/7, session-transfer 5/5, ui-fixes-ef 3/3, warm-ladder 12/12 | all pass |

**Baseline**, proved on untouched main: I made a separate clean detached
worktree of 95b616b (`git worktree add --detach`, since removed) and ran the
same suites with the same serial runner.
- draw-mode.test.mjs fails exactly 2 there: "regenerated draw targets
  distinguish the two Georgias without duplicate display names" and "seeded
  draw sessions contain at most one US state". The count matches the brief,
  but the names do not: the brief said "seeded draw sessions boundingCap,
  584 vs 590". Same 2 names on this branch.
- sketch-repeat.test.mjs fails the same 4 served-history tests on clean
  main, unrelated to this work. Same 4 on this branch.
- account-worker friends.test.mjs fails 8 of 24 on clean main: a stale
  fixture missing migration 0014, and an og-v3 vs og-v4 assertion. The
  partial's fixture fix (add 0014 to the fixture, assert og-v4) is kept, and
  the suite is 24/24 here. Those two fixture fixes are outside this brief.

**Coverage**, per brief 2 section 8, in test/all-sketches-correction.test.mjs:
- N-cap framing: fits; cannot fit, so truth-centred with only what fits;
  truth alone; the camera owner wiring
- highlight state: through the real chips, and the pure layer helper
- far-side culling: split, wrap-around join, closing `Z`, all hidden; one
  projection on every path; no per-frame node creation
- async race: destroy mid-load; pick after destroy; late arrivals do not
  move the camera while a friend is selected
- migration: four cases, plus an explicit navy pick and a cyan pick
- stable bright defaults spread over all 8 bright discs
- identitySeal fallback
- contrast boundary: #757575 white, #767676 black, both sides of
  L = sqrt(0.0525) - 0.05; every disc's pick verified by ratio
- no ink in Customize (structural)
- element ids (structural)
- one palette, no duplicate hex list
- every friend surface reads identitySeal
- declutter markup on Sketch and Pin
- Pin medallion contrast

Stale assertions I updated, because the behavior changed on purpose:
- sketch-results-screen: markup, captions, ink, round wiring. Live-reveal
  friend chips now always wear the friend's seal ring. That matches
  production before this build, where the worker always sent an outline ink;
  only the test fixture lacked one.
- customize-build, customize-seal-sections: Disc is built from the palette;
  Customize saves sync the saved draft.
- draw-ink: rewritten for the seal mirror.
- sketch-repeat: two ink tests are now seal-based.
- draw-interaction: the completed stroke is culled.
- worker friends: a legacy-shape seal now shows the account's stable default
  disc instead of navy.

## Files changed (95b616b..HEAD)

**New:**
- src/account/seal-palette.js
- src/game/draw-projection.js
- test/all-sketches-correction.test.mjs
- scripts/measure-results-strip.mjs
- AUDIT-PARTIAL.md, STATE-ALL-SKETCHES.md

**Modified:**
- account-worker/src/friends.js, account-worker/src/progression.js
- account-worker/test/friends.test.mjs, account-worker/test/progression.test.mjs
- index.html
- src/account/avatar.js, src/account/friends.js, src/account/sheet.js
- src/game/draw-ink.js, src/game/draw-interaction.js, src/game/draw-reveal-framing.js
- src/globe/pin.js
- src/main.js (safeStrip on the mode host)
- src/modes/daily-draw-friends.js, src/modes/daily-draw.js, src/modes/daily-game.js, src/modes/draw-mode.js
- src/styles/game.css
- test/customize-build, customize-seal-sections, draw-ink, draw-interaction, sketch-repeat, sketch-results-screen (all `.test.mjs`)

## Not done, named plainly

- **No 390x844 capture with three drawings.** Two things blocked it: (a) the
  VM had about 1.2 GB available, under the workspace's 1.5 GB floor for
  heavy work, and the full app means headless Chromium with a software
  WebGL globe; (b) scripts/capture-results-rebuild.mjs enters Sketch results
  through the Daily hub's Review card, which 9c157f2 removed, so the harness
  would need a new entry path first. The strip numbers above come from real
  layout without the globe. The camera flow, culling and tags are covered by
  unit and structural tests only, so how they look on screen is unverified.
  Sean's phone is the visual check.
- The Sketch "All rounds" sheet's friends-today chips
  (`mountDrawFriendSummary`) are not seal-coloured. They stay plain, as
  before.
- The All rounds sheet keeps "Score N / 5,000". It is a sheet, not the
  results header; the partial had cut it, and I restored it to stay within
  the brief.
- Visible strip gain is 151px, not about 175px.
- The seal motif glyph is drawn in gold (#ffc76a) on every disc, so on the
  new gold disc it is low contrast. Not changed.
- Migration is derived on every read, never written back. Devices keep a
  dead localStorage key `woe-draw-ink` (no longer read).
- No documentation file was updated. I did not find a doc that describes the
  results screen or ink, but I did not search exhaustively.
