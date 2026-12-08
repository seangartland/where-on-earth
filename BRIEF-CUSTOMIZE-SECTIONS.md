# Brief: Customize Seal tab gets sections and real previews

Workdir: this clone, branch `customize-sections`, from current
prod main (cbf0690). Zero em dashes anywhere, including code
comments and UI copy.

## Sean's direction (2026-12-07 20:28 PT, with his phone screenshot)

On the Customize screen's Seal tab, every tile shows the same
generic navy disc with a letter, so "Navy disc", "Burgundy
disc" and "Forest disc" look identical, and three tiles carry
checkmarks at once with nothing saying why. His words: these
should show a preview of the unlock, and be split by section
so it is clear you pick one color, one ring, and so on.

## What is actually going on (verified, start here)

- The Seal kind in IDENTITY_CATALOG (src/account/sheet.js,
  around line 457) is three independent choices flattened
  into one list: disc:* (navy, burgundy, forest, charcoal),
  motif:* (globe, plane, compass, camera, mountain, star),
  ring:* (level, bronze, silver, gold). The equipped seal is
  a composite of one of each, which is why three checkmarks
  show at once.
- The real seal renderer already exists: renderAvatar and
  sealConfig in src/account/avatar.js render the composite
  SVG (disc gradient, motif glyph, ring). The equipped strip
  at the top of Customize uses it.
- The grid's preview() for the Seal kind returns a letter
  swatch (name.slice(0, 1)) instead of the render. That is
  the fake preview to replace.

## The build

1. Split the Seal tab into three labeled sections, Disc,
   Motif, and Ring, each with its own small heading and grid,
   in that order. It must read at a glance as: pick one disc,
   one motif, one ring. Exactly one equipped checkmark per
   section.
2. Every Seal tile previews the real unlock: render the
   player's current seal through renderAvatar with only that
   tile's part swapped in (a disc tile shows the seal in that
   disc color with the current motif and ring; a motif tile
   shows the current seal wearing that motif; a ring tile
   shows the current seal with that ring). Use the existing
   renderer and config; do not draw new art or a parallel
   preview system.
3. Locked tiles keep showing their real preview (that is the
   point of a preview: seeing what you are earning toward)
   with the unlock condition under the name, and stay
   non-equippable, as today. Keep the locked treatment
   legible, not blanked out.
4. Check the other tabs for the same class of defect and fix
   only what is actually fake: Banners tiles must preview the
   real banner treatment (the banner-swatch / data-card
   rendering the strip uses), Ink tiles must show the real
   ink color, Titles are text and their name is the preview.
   If a tab already previews honestly, leave it alone and say
   so in the report.
5. Do not regress what is already fixed: tap-to-equip with
   instant persistence and no Save button, the equipped strip,
   the tab row, and the panel geometry from the Passport-load
   fix (test/customize-passport-path.test.mjs must stay
   green; the async content still reserves its final layout
   space). The sections scroll inside the panel if they need
   to; the panel itself does not move or resize.

## Tests and verification

Update or add tests covering: the Seal tab renders three
sections in order, exactly one selected tile per section,
and Seal previews are real avatar renders (SVG) rather than
letter swatches. Full suite: only the 3 pre-existing sharp
failures acceptable.

Verify on the real path with the game.local Playwright
harness (pattern in ~/workspace/map-game/woe-customize-fix-build):
open the Passport signed in, tap Customize, capture the Seal
tab at 390x844 and 390x700 showing all three sections with
distinct real previews (the four disc tiles must visibly
differ in color). Run captures in the foreground. If Chromium
will not run in your sandbox, leave the harness ready and say
so; the check-back runs it.

Deliverables: the change committed in phases on this branch
and pushed, plus REPORT-CUSTOMIZE-SECTIONS.md (what changed
per tab, with the disc-tile color check evidence). Do not
merge or deploy; the check-back does that.
