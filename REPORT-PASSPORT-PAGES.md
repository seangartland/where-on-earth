# Passport cover and pages report

## Structure built

Passport now opens to a fixed navy cover with the gold inset rule, seal,
identity card, compact level progress block, Customize action, and four paper
page edges. Each edge opens a cream paper page that slides in from the right.
Every page has a back chevron and the compact X close control.

The cover remains the opening state and is not vertically scrollable. The
approved lean treatment removes the XP explainer sentence and retains the XP
to-go information in the compact progress block.

## Section mapping

| Previous Passport section | New location |
| --- | --- |
| Identity and Customize | Cover |
| XP progress | Cover |
| Pack progress and postcard shelf, including extent card faces | Postcards page |
| Sketch gallery | Sketch page |
| Friend rows and Add friends | Friends page |
| Seven stats and achievement preview with cabinet action | Record page |

The existing account-sheet actions, friend profile actions, and postcard pack
placement data flow remain in place. Pack placement opens the Postcards page.
No shared helper moved.

## Orchestrator fixes during the check (2026-12-06)

The lane's report was present, but its captures had never run (Chromium was
blocked in the lane sandbox) and the app did not boot: initPassport called
addEventListener on the removed collections button, which is null in the new
markup. Fixes applied in the foreground during this check:

- passport.js: the collections listener is now optional-chained, matching the
  removed button (the Collections entry stays hidden, as before).
- capture.mjs: opens the Passport through the woe-open-passport window event
  instead of clicking the home tile, which stays hidden until the player has
  passport visits.
- game.css: cream-page overrides so the Browse pill, Add friends, View
  cabinet, and the Sketch Daily link use readable navy ink on paper instead
  of the pale colors meant for the old dark scroll.
- Two tests updated to the approved behavior: the Sketch gallery mounts on
  the Sketch page (ppEls.sketch), and the XP explainer copy is cut.

## Captures

The foreground capture harness at shots/passport-pages/capture.mjs seeds
account, progression, and friend data, then captures the cover at 390x844
and 390x700 plus all four pages at 390x844. Verified by the orchestrator
(2026-12-06, second full run after the fixes):

- Cover (both sizes): navy cover, seal and PASSPORT wordmark, Maya identity
  card with Customize pill, LEVEL 4 gold bar with 80 XP to go, no explainer
  line, four page edges with counts (Postcards 0 / 400, Sketch 0 played,
  Friends 1, Record 7 stats), X at top right. result.json records
  scroll: false and overflowX: false at both 390x844 and 390x700.
- Postcards: back chevron and X, PASSPORT COLLECTION eyebrow, the
  0 / 400 pack postcards collected progress line, Browse pill, and the
  World Capitals shelf grid.
- Sketch: back chevron and X, gallery empty state with the Daily link.
- Friends: back chevron and X, Ana friend row (Level 2) and Add friends.
- Record: back chevron and X, the 7-stat grid (4, 900, 1,200, 1, 6, 2, 4)
  and the achievements preview with View cabinet.
- No horizontal overflow on any capture.

## Verification

- node --check src/meta/passport.js passed.
- node --check shots/passport-pages/capture.mjs passed.
- Static import-cycle check passed across 95 source modules (lane run);
  the merge run repeats the cycle check through the deploy versioning.
- Full suite at merge time: see the merge record in the where-on-earth
  chat; only the 3 pre-existing sharp image-mirror failures are acceptable.

## Scope note

The build worktree also contains unrelated changes to the draw target
assets and pool report from another lane. They were not part of this
Passport work and were not merged with it.
