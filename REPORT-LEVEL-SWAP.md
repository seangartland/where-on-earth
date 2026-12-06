# Report: home Passport card shows level progress instead of counts

Branch `home-passport-level`, relaunched after the first lane died on the
Claude session limit. The earlier implementation was lost (both src files
were back at HEAD); this is a fresh implementation per BRIEF-LEVEL.md,
confirmed against BRIEF-LEVEL-RESUME.md's state notes.

## What changed

`src/meta/passport.js`:

- The home card's counts line (`<p class="passport-count">...`) is
  replaced with a level block: `LEVEL <span data-passport="level-num">`
  in the same spaced gold capitals as the PASSPORT wordmark, a thin gold
  progress track/fill, a quiet `{xpToNext} XP to Level {level+1}` line,
  and the same chevron.
- `refreshHomeProgression()` (the same `progression()` fetch that already
  renders the cover seal) now also sets `levelNum.textContent`,
  `levelFill.style.width` (percent of `xpIntoLevel` over `levelSpan`,
  same math as `renderXpBar`), and `levelXp.textContent`. No second
  fetch was added. When there is no profile (signed out or the fetch
  fails), the block stays empty since nothing but this callback ever
  writes to it; there is no counts-line fallback.
- `passportEls.found` / `passportEls.earned` and their writes in
  `syncPassport()` are removed; the Passport screen's own stats grid is
  untouched (it does not use these fields).

`src/styles/game.css`:

- Added `.start-screen .passport-level-block/.passport-level-head/
  .passport-level-track/.passport-level-fill/.passport-level-xp` near
  the old `.passport-count` rules: gold label text in the wordmark's
  font and letter-spacing, a 4px gold-on-translucent bar, and a quiet
  XP line. Tight margins (8px block top, 4px around the track, 4px
  above the XP line, line-height 1 on both text rows) keep the card
  close to its old height.
- Removed the now-dead `.passport-count`, `.passport-earned`,
  `.passport-streak` rules (both the `.start-screen` cover set and the
  unprefixed mail-paper set) since nothing renders those classes
  anymore; `passport-streak` was already unused in JS before this
  change.

## Tests

- `node --check src/meta/passport.js`: passes.
- `node --test test/*.test.mjs`: 366 tests, 363 pass, 3 fail. The 3
  failures are the pre-existing sharp image-mirror files
  (`test/image-mirror-transcode.test.mjs`,
  `test/image-mirror-upload.test.mjs`,
  `test/image-mirror-verify-image.test.mjs`), unrelated to this change.
  The already-updated `test/passport-summary.test.mjs` passes, including
  the new level-block assertions.
- The test run regenerated `assets/draw-targets.json` with a new
  `generatedAt` only; reverted before committing, per the resume brief.

## Capture verdicts

Ran `node shots-level/capture.mjs` in the foreground (not backgrounded)
against the final code, at 390x844 and 390x700, both returning-player
(30 places, 12 earned) with a mocked signed-in profile at level 7.
`shots-level/report.json` for both sizes:

- `levelHeadText`: "LEVEL 7"
- `levelHeadTransform`: "uppercase"
- `levelHeadColor`: "rgb(231, 191, 114)" (the wordmark's gold)
- `levelFillWidth`: "46.6667%" (420 of 900 XP into the level)
- `levelXpText`: "480 XP to Level 8"
- `hasCountsLine`: false
- `passportHeight`: 145px (first pass before the CSS tightening above
  measured 156px; after tightening the block's margins and line-heights
  it landed at 145px, within about 10px of the pre-change counts-line
  card)
- `pageErrors`: [] for both sizes

Saved `home-level-844.png` and `home-level-700.png` in this workdir;
visually confirmed the gold LEVEL line, filled bar, XP line and chevron
on the passport cover, with no counts line.

## Commit and push

Committed in small phases and pushed to the github remote on
`home-passport-level`. No deploy; the orchestrator merges and deploys.
