# Report: Customize Seal tab gets sections and real previews

Branch `customize-sections`, from prod main (cbf0690).

## What changed, per tab

### Seal
- `IDENTITY_CATALOG.Seal` (src/account/sheet.js) changed shape from one flat
  array to an object of four ordered groups: Disc, Motif, Ring, Topper. Disc,
  Motif, and Ring are the three the brief named. Topper (no topper, santa
  hat, antlers) was already a fourth independently-equippable part of the
  same composite (its own field on the loadout, its own checkmark), so it
  gets the same section-and-real-preview treatment rather than being
  silently dropped from the tab. This is a judgment call, not something the
  brief asked for by name; flagging it here as requested when something is
  ambiguous.
- The Seal tab now renders one `<section class="customize-section">` per
  group, each with a small `<h3 class="customize-section-head">` heading
  (Disc, Motif, Ring, Topper) and its own `.customize-grid`, in that order.
  Exactly one tile is checked per section, because each section only
  contains the ids for its own composite field.
- Every Seal tile's preview is a real `renderAvatar` render of the player's
  current seal with only that tile's part swapped in: a disc tile swaps
  `disc`, a motif tile swaps `motif`, a ring tile swaps `ring`, a topper
  tile swaps `topper`, and every other part (including the player's
  initials and level-based ring metal) stays as the player's own seal. This
  replaces the old `name.slice(0, 1)` letter swatch. No new art or parallel
  preview system; it reuses `renderAvatar`/`sealConfig` from
  src/account/avatar.js exactly as the equipped strip already does.
- Locked tiles still render the same real preview (so you can see what
  you're earning toward) and stay disabled, with the unlock condition
  shown underneath, same as before.

### Banners, Ink (Outline), Titles
Checked for the same class of defect. All three were already honest:
- Banners tiles render `<i class="banner-swatch" data-card="...">`, the
  same class and data attribute the equipped strip's banner swatch uses, so
  the grid already shows the real banner treatment.
- Ink tiles render `<i class="outline-swatch" style="--outline-ink:...">`
  with the real ink hex color from `DRAW_INKS`, same as the strip's ink
  swatch.
- Titles are text; the tile's name is already the preview, per the brief.
No changes made to these three tabs.

## Non-regression

- Tap-to-equip with instant persistence, no Save button: unchanged, same
  `save()`/event-listener wiring.
- The equipped strip, tab row, and 4-tab set: unchanged.
- Panel geometry from the Passport-load fix: `test/customize-passport-path.test.mjs`
  stays green. The loading skeleton (`renderCustomizerLoading`) now mirrors
  the same four-section, real-heading structure the loaded Seal tab uses
  (shimmer placeholder grids, real "Disc"/"Motif"/"Ring"/"Topper" headings),
  so it reserves the exact same layout the real content lands in. Verified
  live (see below): panel top/bottom, the "Customize" heading, and the
  first grid's top position are all pixel-stable between the loading and
  loaded states, at both 390x844 and 390x700.
- The sections scroll inside the panel (a new `.customize-sections` wrapper
  carries the scroll/overflow behavior that `.customize-grid` used to carry
  alone); the panel itself keeps its fixed min/max-height and does not move
  or resize.

## Tests

- `test/customize-build.test.mjs`: updated the one assertion that depended
  on Seal being a flat array (now checks the `Seal: {` object shape and
  each of the four `    Section: [` groups).
- `test/customize-seal-sections.test.mjs` (new): catalog order
  (Disc, Motif, Ring, then Topper), the per-section render driven by
  `Object.entries(IDENTITY_CATALOG.Seal)`, the real-avatar preview (and
  absence of the old letter-swatch code), the one-part-swapped preview
  loadout, the one-equipped-tile-per-section equality logic, the loading
  skeleton mirroring the sectioned layout, and that Banners/Ink/Titles
  previews were left untouched.
- Full suite: `node --test "test/**/*.test.mjs"` => 427 pass, 3 fail. The 3
  failures are the pre-existing sharp failures named in the brief
  (test/image-mirror-transcode.test.mjs, test/image-mirror-upload.test.mjs,
  test/image-mirror-verify-image.test.mjs), unrelated to this change.

## Live verification (game.local Playwright harness, run in foreground)

`shots-customize-sections/capture.mjs` (pattern adapted from
shots-customize-fix/capture.mjs): opens the Passport signed in, taps
Customize, and captures the Seal tab at both 390x844 and 390x700.

Measured, not estimated, from the live DOM after the real profile loaded:

- Section order: Disc, Motif, Ring, Topper.
- Disc tile colors read directly off each tile's rendered SVG disc circle:
  navy `#1e4e9c`, burgundy `#7a2230`, forest `#1f4d3a`, charcoal `#2b2f36`,
  4 distinct colors, matching `SEAL_DISCS` in src/account/avatar.js.
- Every tile in every section has a real `<svg>` preview (`hasSvgPreview`
  true for all 17 tiles across the 4 sections).
- Exactly one selected tile in each of the 4 sections.
- No page errors at either viewport size.
- `layoutStable` true at both 390x844 and 390x700 (panel top/bottom,
  heading top, first-grid top all match within 0.1px between the loading
  skeleton and the loaded Seal tab).

Screenshots: shots-customize-sections/passport-customize-seal-390x844.png
and shots-customize-sections/passport-customize-seal-390x700.png. Raw
measurements in shots-customize-sections/result.json.

## Not done

Not merged or deployed, per the brief; the check-back does that.
