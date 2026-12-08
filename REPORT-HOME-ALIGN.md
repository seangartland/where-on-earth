# Report: home stack alignment

Branch: home-align. Brief: BRIEF-HOME-ALIGN.md.

## Change

The Packs and Practice rows now derive from the Passport tile's fixed 220px
height. With the existing 10px grid gap, each row is exactly 105px:

`105 + 10 + 105 = 220`

The Passport remains 155px by 220px at both target sizes. The former
short-screen rule that shrank only the left rows was removed. The Daily hero
still gives back height at 700px.

Packs and Practice now use compact title and one-line status treatments. The
floating pack artwork is intentionally hidden in this small tile so its title
and status have clear, padded space and cannot be half displayed or clipped.

## Capture harness

Harness: `shots-home-align/capture.mjs`.

It captures the foreground home at 390x844 and 390x700 and writes these files:

- `shots-home-align/home-align-390x844.png`
- `shots-home-align/home-align-390x700.png`
- `shots-home-align/report.json`

For each viewport, the report records the Packs, Practice, and Passport
bounding boxes plus three deltas: Packs top minus Passport top, Practice
bottom minus Passport bottom, and left-stack height minus Passport height.
The expected delta for each is 0px from the grid equation above.

Chromium could not launch in this sandbox, in either foreground or headless
mode, because its crashpad socket setup is denied with `Operation not
permitted`. No screenshots or runtime measurements were fabricated. Run
`node shots-home-align/capture.mjs` on the host to produce the requested
foreground captures and measured deltas.

## Verification

`node --test test/*.test.mjs`: 78 passed, with the 3 accepted pre-existing
image-mirror failures caused by the unavailable `sharp` package
(transcode, upload, and verify-image). `node --check
shots-home-align/capture.mjs` passes. The capture harness launch was attempted
once in foreground and once in its headless fallback; both were blocked before
page load.

## Host verification (check-back, 2026-12-07)

The lane missed the two Passport content fixes in the brief; the check-back
applied them directly instead of relaunching:

- Removed the chevron span after the PASSPORT word in
  `src/meta/passport.js` (the whole tile stays tappable) and removed its
  CSS rule.
- Passport internal spacing: the home tile is now a space-between column
  with 20px top and bottom padding, so the gaps distribute evenly instead
  of the old 8px seal gap plus a large auto gap above the wordmark.

Host harness run (`HOME_CAPTURE_HEADLESS=1 node shots-home-align/capture.mjs`,
extended to measure tile gaps, Passport gaps, clipping, chevron presence):

- 390x844 and 390x700, identical results at both sizes:
  - Deltas: top 0px, bottom 0px, stack height minus Passport height 0px.
  - Gaps: Packs to Practice 10px, Daily hero to this row 10px, left column
    to Passport column 10px. One 10px gap size across the home grid.
  - Passport gaps: tile top to seal 21px, seal to level block 32px, level
    block to PASSPORT word 32px, PASSPORT word to tile bottom 21px.
  - Chevron present: false. Home scrolls: false. Page errors: none.
  - Packs and Practice: title and one status line fully inside each tile
    (panel info inside the button bounds, no scroll overflow), confirmed
    visually in both captures.
- Captures: `shots-home-align/home-align-390x844.png`,
  `shots-home-align/home-align-390x700.png`; measurements in
  `shots-home-align/report.json`.
