# Report: home vertical Passport card

Brief: BRIEF-HOME-VERTICAL.md. Branch: home-passport-vertical, based on prod main 50ca941.
Lane note: the Sonnet lane died before writing this report; its code and captures were complete in the tree. The orchestrator check (2026-12-06 16:35 PT run) verified the captures, ran the suite, wrote this report, and merged. Zero em dashes in this report and in the changed files.

## The new arrangement

Daily stays a wide hero on top, unchanged. Below it the home panels become a grid with two columns:

- Left column: Packs on top (grid row 2), Practice directly underneath it (grid row 3), each 105px tall at full height, stacked so together they fill the row height.
- Right column: the Passport card as a portrait card spanning both rows (grid row 2 / span 2), 155px wide, flex column with space-between so the cover sits at the top and the level block sits toward the bottom. Its own margin is 0 inside the grid; the old direct-child margin rule now only reaches the recs variant, where the card stays a block below the grid.

The Passport placement change is in src/meta/passport.js: on the default home the card is appended inside the mode-buttons grid instead of after it. The recs variant is unchanged.

The portrait card keeps the cover identity from the level swap: centered seal and emblem at the top, PASSPORT in spaced gold capitals under it, then the level block (LEVEL line in spaced gold capitals, the thin gold progress bar, the quiet XP-to-go line) toward the bottom. Nothing added, nothing dropped. The whole card remains one tap target into the Passport.

## Card dimensions at 390 wide

- At 390x844: 155px wide by 220px tall, width to height ratio 0.70, matching a real passport (about 88 by 125 mm).
- At 390x700: 155px wide by 194px tall (the short-screen tier gives back height: Packs and Practice drop to 92px each and the Daily hero to 140px, so the card height follows the stack).
- At 375x560: 155px wide by 194px tall.

## Globe slice treatment

Stacking breaks the old side-by-side slice offset math, which assumed two columns sharing one row reading as one continuous image. Each of Packs and Practice now crops its own simple cover slice (left 0, width 100 percent, object-position 50 percent 40 percent) instead of forcing the shared slice. This is stated in a comment in game.css at the rule.

## Capture results

Harness: shots-vertical/capture.mjs, signed-in seeded state, run in the foreground. Captures: home-vertical-844.png, home-vertical-700.png, home-vertical-560.png in this workdir; measurements in shots-vertical/report.json.

- 390x844: fits with no scrolling (scrollHeight 844, clientHeight 844). Logotype fully clear, glyph top at 168px. Passport visible at 155x220.
- 390x700: fits with no scrolling (scrollHeight 700, clientHeight 700). Logotype fully clear, glyph top at 120px. Passport visible at 155x194.
- 375x560: fits with no scrolling (scrollHeight 560, clientHeight 560), which is stricter than the brief requires (the Passport bottom was allowed to scroll). Logotype fully clear, glyph top at 52px.
- Level block renders in all three: Level 7, 180 XP to Level 8.
- No horizontal overflow in the captures at 390 and 375 widths; the grid is 1fr plus a fixed 155px column, so the left column absorbs width changes down to 360.
- No page errors. Console shows only the harness 404s for the mocked account API routes other than progression.

Orchestrator visual check of all three captures: Daily hero unchanged; left column Packs over Practice; right column portrait Passport with centered emblem, PASSPORT wordmark, gold level bar, and LEVEL 7 block; nothing clipped at any height.

## Suite results

- node --check src/meta/passport.js: passes.
- Full suite node --test test/*.test.mjs: 371 tests, 368 pass, 3 fail. The 3 failures are the pre-existing sharp image-mirror files (image-mirror-transcode, image-mirror-upload, image-mirror-verify-image), the only acceptable failures per the brief.
- A stray regeneration of assets/draw-targets.json produced during capture runs was reverted; it is not part of this change.
