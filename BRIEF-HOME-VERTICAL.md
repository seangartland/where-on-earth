# Brief: home layout, Practice under Packs, vertical Passport card

Workdir: this clone, branch `home-passport-vertical`, based on prod
main 50ca941. Sean directed this layout change on 2026-12-06 and
authorized applying it directly. Zero em dashes anywhere, including
comments and the report.

## The change

Today's home (read the current structure first: the start screen in
index.html, the home sections of src/styles/game.css including the
tiered panels block and the Opus spec block, and the home Passport
card template in src/meta/passport.js): a wide Daily hero, Packs and
Practice as half-width panels side by side, then a wide Passport
card styled as a passport cover carrying the level line and gold
progress bar (the level swap that just shipped).

New arrangement, everything else unchanged:
1. Daily hero stays exactly as it is, wide, on top.
2. Below it, a two-column row:
   - Left column: Packs on top, Practice directly underneath it,
     stacked, together filling the row's height.
   - Right column: the Passport card, now a VERTICAL (portrait)
     card spanning the full height of the Packs plus Practice pair,
     proportioned like a real passport (a real passport is about
     88 by 125 mm, a width to height ratio near 0.70; land the card
     near that ratio at phone widths, roughly 150 to 165 px wide
     and 205 to 225 px tall at a 390 px viewport).
3. The portrait Passport card keeps the cover identity and is
   composed for portrait: the gold globe emblem centered in the
   upper half, PASSPORT in spaced gold capitals under it, a gold
   foil rule, then the level block from the level swap (LEVEL line
   in spaced gold capitals, the thin gold progress bar, the quiet
   XP-to-go line) toward the bottom. The player's seal stays where
   the level swap put it if it is part of the cover treatment; read
   the current template and keep its elements, rearranged for
   portrait, nothing added, nothing dropped. The whole card remains
   one tap target into the Passport, as today.
4. Packs and Practice keep their current content, art, and labels;
   only their arrangement and dimensions change (stacked in the left
   column instead of side by side). The globe slice treatment the
   pair shares today should still read as one continuous image
   across the two stacked panels if the current CSS makes that
   feasible; if the stacked geometry breaks the slice math, say so
   in the report and use each panel's own art treatment instead of
   forcing it.

## Fit requirements

- At 390 by 844 and 390 by 700, the whole home (logotype, Daily,
  the new row) fits with no scrolling and nothing clipped; the
  logotype keeps its safe-area top padding from the Opus spec.
- At 375 by 560 (the compact case), the existing compact tier rules
  still apply; the Passport bottom may scroll as it does today, the
  logotype must stay fully clear.
- No horizontal overflow at 360, 375, or 390 widths.

## Verification

- Reuse the capture harness pattern from
  ~/workspace/map-game/woe-home-spec-build/shots-spec/capture.mjs:
  copy it into this workdir as shots-vertical/, retarget ROOT here,
  and capture the home at 390x844, 390x700, and 375x560, signed-in
  state included (the level block needs a profile). Run captures in
  the FOREGROUND, never as a background task inside your session
  (that pattern has killed lanes). View the captures yourself and
  report what you see: proportions, fit, any clipping.
- Full suite `node --test test/*.test.mjs`; only acceptable failures
  are the 3 pre-existing sharp image-mirror files. node --check any
  changed JS. No new import cycles.
- Commit in phases and push to the github remote on this branch. If
  the sandbox blocks .git writes, leave the work in the tree and say
  so in the report.
- No deploy. The orchestrator merges and deploys.

## Deliverable

REPORT-HOME-VERTICAL.md in this workdir: the new arrangement, the
card's final dimensions at 390 wide, what happened to the globe
slice treatment, capture results per height, and suite results.
