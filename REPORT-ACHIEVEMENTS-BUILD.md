# Report: achievements badge grid built into the Passport

Workdir: this clone, branch `achievements-build`. Built from
BRIEF-ACHIEVEMENTS-BUILD.md against the approved mockup
(MOCKUP-ACHIEVEMENTS.html, shots-ach/, Sean approved 2026-12-06
20:56 PT) plus the split ruling in NOTE-PAGE.md (Sean, 2026-12-06
19:48 PT): achievements are their own Passport page, split from the
stats.

## What changed, per file

### src/meta/achievement-badges.mjs (new)

DOM-free module carrying the badge SVG language and the modal's
content rules, so both are plain, test-importable logic:

- `SECRET_ACHIEVEMENT_IDS` / `isSecretHidden(id, earned)`:
  perfect-itinerary and around-the-world are secret only while
  unearned. The worker's achievement definitions are unchanged; this
  is a client-side presentation choice only, as the brief specifies.
- `achievementBadgeSvg(category, id, earned)`: renders the category
  frame (consistency shield, precision wreath/ring, breadth banner,
  seasonal striped seal) plus a two-tone glyph, carried over from the
  mockup's icon set (same ids, same icon assignments). A
  secret-and-unearned badge instead renders a blank double-ring
  silhouette with no glyph at all, replacing the mockup's exclamation
  mark, which read like an alert icon. perfect-itinerary and
  around-the-world get their own icon (compass, globe) for the
  earned state, since the mockup never designed one (it always shows
  them as secret).
- `achievementModalViewModel(def, earned)`: the modal's full content
  plan (eyebrow, name, which lines to show) for the three states:
  secret and unearned, earned, and unearned-with-progress. The
  Unlocks line's rule lives here: `showUnlocks` is true only when
  `def.reward` is non-null, earned or not.

### src/meta/passport.js

- Cover: a fifth page edge, `Achievements`, added after Record,
  wired through the existing generic `data-pp-open` / `data-pp-page`
  binding (no new binding code needed for open/back).
- New page `data-pp-page="achievements"`: cream paper like its
  siblings, back chevron and compact X top corners, eyebrow
  `Passport` (renders as PASSPORT via the existing uppercase
  `.pp-page-eyebrow` style, not "Passport Record"), title
  `Achievements`, the `N of M earned` count line, and the 3-column
  badge grid built from `profile.achievementDefinitions` plus the
  earned set in `profile.achievements`.
- `renderAchievementsPage(definitions, earned)`: builds the grid,
  using `isSecretHidden` to swap in the "Secret" label and
  `achievementBadgeSvg`'s blank silhouette for the two secret,
  unearned ids.
- `openAchievementModal(id)` / `closeAchievementModal()`: apply
  `achievementModalViewModel`'s plan to the modal's elements, filling
  the Unlocks chip with the existing `rewardLabel` (from
  `progression-view.mjs`) and `IDENTITY_CATALOG` (now exported from
  `sheet.js`). The modal closes with the compact X, a backdrop tap,
  or Escape (captured on `window` so it closes the modal before the
  Passport's own Escape handler could close the whole book).
- Record page: the achievements preview and its "View cabinet" button
  are removed; `ppEls.record.innerHTML` now carries only the eyebrow
  and the 7-stat grid. The `recent` (top-3-earned) computation that
  only fed the removed preview is gone with it.
- Comment above `renderPassportIdentity` updated to describe the
  split (cover identity, Record's stat-only page, Achievements as its
  own page, no more cabinet) instead of the pre-split layout it used
  to document.

### src/account/sheet.js

- `IDENTITY_CATALOG` now exported (`src/meta/passport.js` needs it
  for the Unlocks chip's player words).
- `renderCabinet` and `openCabinetSheet` removed: the achievement
  cabinet's only caller was the Record page's "View cabinet" button,
  which the brief removes along with the preview it lived under.
- The now-unused `rewardLabel` import removed (it was only used
  inside the deleted `renderCabinet`).

### src/styles/game.css

- New rules for `.pp-ach-*` (the badge grid: count line, 3-column
  grid, badge, medal, name, locked/secret states) and `.ach-modal-*`
  (the modal's navy backdrop, cream card, eyebrow, medal, condition,
  progress bar, Unlocks/Earned detail rows, secret copy). Colors are
  the mockup's navy-and-gold values (not the dark-theme tokens used
  elsewhere), since the brief calls for that identity on the cream
  page per Sean's 2026-12-06 20:57 PT color ruling.
- `@media (max-height: 700px)` tightened slightly (`.pp-page-edges
  button` min-height 40px to 37px, `.pp-cover-prompt` margin-top 8px
  to 6px) so the fifth edge still fits the 390x700 cover with no
  scroll.
- Orphaned cabinet-only CSS removed (it was exclusively reachable
  through the deleted cabinet view): the `.cabinet`, `.cabinet-group`,
  `.cabinet-group-head`, and `.cabinet-item` rules, and the
  `data-view="cabinet"` panel-coloring rules. `.account-open-cabinet`
  was already dead before this change (no JS referenced it even
  before), so it was left alone rather than folded into this cleanup.
  `.pp-paper .traveler-achievement-preview` (scoped only to the now-
  removed Record section) was trimmed from its shared rule; the
  sibling `.pp-paper .traveler-friends` part stays, since the Friends
  page still uses it.

### test/achievement-badges.test.mjs (new)

Direct ESM import of the new DOM-free module (16 tests total across
both new files): the two secret ids are exactly perfect-itinerary and
around-the-world; `isSecretHidden` is true only for a secret id that
is not yet earned; the modal view model hides name/condition/reward
for secret-and-unearned and reveals them once earned; the Unlocks
line's reward-null rule holds earned or not; the progress line only
shows while unearned and never when a definition has no progress
target; and `achievementBadgeSvg` draws the blank silhouette (no
`<path>`, matching "no glyph detail") for secret-and-unearned but a
real frame and icon once a secret badge is earned or for any ordinary
achievement.

### test/achievements-page-wiring.test.mjs (new)

Source-level checks in this codebase's established style (regex
assertions against the built HTML templates, matching
`test/ui-fixes-ef.test.mjs`'s pattern): the cover's five
`data-pp-open` buttons are exactly `postcards, sketch, friends,
record, achievements`; the Achievements page's eyebrow is literally
`Passport`, not `Passport Record`; the Record page template contains
no `pp-open-cabinet`, no `traveler-achievement-preview`, and no
"View cabinet" text; `sheet.js` and `passport.js` reference no
`openCabinetSheet` or `renderCabinet`; `IDENTITY_CATALOG` is
exported; and none of the three touched/new source files contain an
em dash.

## Test results

Full suite (`node --test "test/**/*.test.mjs"`): 395 pass, 3 fail.
The 3 failures are the pre-existing `image-mirror-*` failures named
as acceptable in the brief (confirmed unchanged against a baseline
run on this same workdir before any edits). 16 of the 395 passing
tests are the two new files above; none of the pre-existing 379 were
touched or needed updating.

## Captures and verdicts

Foreground Playwright harness at `shots-ach-build/capture.mjs`,
modeled on `shots/passport-pages/capture.mjs`: seeds a signed-in
profile with the real 28-achievement shape (ids, categories,
conditions, rewards copied from `account-worker/src/progression.js`,
with the mockup's first 9 ids earned, matching its "most earned up
front" layout for an easy side-by-side). Verified against
`shots-ach-build/result.json` and by viewing every PNG directly (not
just trusting the JSON):

- **cover-390x700.png**: navy cover, five page edges (Postcards,
  Sketch, Friends, Record, Achievements), Achievements reads `9 / 28`.
  `result.json` confirms `scroll: false` and `overflowX: false` at
  390x700, five edges counted.
- **achievements-page.png**: cream paper, back chevron and X top
  corners, eyebrow PASSPORT, title Achievements, "9 of 28 earned",
  3-column badge grid in the mockup's navy-and-gold language; the two
  secret, unearned badges (perfect-itinerary and around-the-world)
  render as a plain gray silhouette with no glyph and the label
  SECRET, not the mockup's exclamation mark.
- **modal-earned.png** (Sharp Eye): big gold badge, name, condition,
  an Unlocks chip reading "Sharp Eye title", and an Earned date.
- **modal-progress.png** (High-Flyer, unearned, not secret): gray
  badge, name, condition, a Progress bar reading "3 of 10 High-score
  Dailies", and an Unlocks chip; no Earned line.
- **modal-secret.png** (Perfect Itinerary, secret and unearned): gray
  blank-silhouette badge, heading "SECRET", no condition, no
  progress, no Unlocks line, just "A hidden achievement. Keep playing
  to reveal it."
- **record-page.png** (bonus, not in the brief's required list but
  cheap to add): the 7-stat grid only, no achievements preview, no
  View cabinet button. `result.json` confirms
  `hasAchievementPreview: false`, `hasCabinetButton: false`,
  `statCount: 7`.

## Commits

Three phases on `achievements-build`, each committed:

1. `Achievements badge grid: its own Passport page, split from
   Record` - the implementation and both new test files.
2. `Achievements page captures: cover no-scroll proof, page, and
   three modal states` - the capture harness and its PNGs/result.json.
3. This report.

Pushed to the `achievements-build` branch on the github remote after
this report's commit.

## Note

The workdir carries three pre-existing uncommitted changes unrelated
to this brief (`REPORT-POOL2.md`, `assets/draw-targets-small.json`,
`assets/draw-targets.json`, a draw-target pool regeneration diff from
`build/make-draw-targets.mjs`). They were present before this build
started and were not touched, staged, or committed by this work.
