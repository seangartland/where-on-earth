# Brief: home Passport card shows level progress instead of counts

Workdir: this clone, branch `home-passport-level`, based on prod main
8f9d9fe. Sean approved this swap on 2026-12-06: on the home screen's
Passport card, replace the counts line ("30 places · 12 postcards") with
level progress.

## The change

In `src/meta/passport.js`, the home card template (around line 1350)
renders:

    <p class="passport-count"><b data-passport="found">0</b> places<span class="passport-earned" data-passport="earned"></span><span class="passport-chevron">›</span></p>

Replace that counts line with a level block that keeps the passport
cover reading:

- A line in the same spaced gold capitals as the PASSPORT wordmark:
  `LEVEL 7`
- A thin gold progress bar under it, filled to the player's progress
  through the current level.
- A small quiet line under the bar: `120 XP to Level 8` (use the real
  xpToNext wording the profile data carries).
- Keep the chevron.

Data: `refreshHomeProgression()` in the same file already fetches the
profile via `progression()` (it renders the cover seal from it). The
profile carries `level`, `xpIntoLevel`, `levelSpan`, and `xpToNext`
(the same fields `renderXpBar` in src/account/progression-view.mjs
uses). Render the level block from that same fetch; do not add a second
fetch. When there is no profile (signed out or the fetch fails), the
level block stays empty and the card shows just the cover; do not fall
back to the counts line.

Remove the now-dead counts rendering (`passportEls.found` /
`passportEls.earned` writes in syncPassport and their element map
entries) if nothing else uses them; grep first. The Passport screen's
own stats grid keeps the places and postcards counts; do not touch it.

Style in `src/styles/game.css` near the existing `.passport-count`
rules: gold bar on the navy cover, thin (about 4px), track a darker
navy or translucent white, fill the same gold as the wordmark. The card
height should stay close to today's; the level block replaces the
counts line, it does not add a new row's worth of height beyond a few
pixels for the bar.

## Rules

- Tests: run `node --check` on changed JS and the full suite
  `node --test test/*.test.mjs` from the repo root. Only acceptable
  failures: the 3 pre-existing sharp image-mirror files. If a test
  asserts the old counts markup on the home card, update it to the new
  intended behavior and name it in the report.
- Commit in small phases and push to the github remote on this branch.
  If the sandbox blocks .git writes, leave the work in the tree and say
  so in the report.
- No deploy. The orchestrator merges and deploys.

## Verification captures

Reuse the harness in `~/workspace/map-game/woe-home-spec-build/shots-spec/capture.mjs`
(copy into this workdir under shots-level/, retarget ROOT here). Capture
the returning-player home at 390x844 and 390x700. The harness mocks the
account API; make sure the mock returns a profile with a level so the
level block renders (the fold harness in woe-profile-fold-build seeded
one). Check: LEVEL line present in gold capitals, bar filled to a
sensible fraction, XP-to-go line present, no counts line, card height
within about 10px of the pre-change card, no console page errors.
Save as home-level-844.png and home-level-700.png in this workdir.

## Deliverable

REPORT-LEVEL-SWAP.md in this workdir: what changed, test results,
capture verdicts. No em dashes anywhere, including code comments.
