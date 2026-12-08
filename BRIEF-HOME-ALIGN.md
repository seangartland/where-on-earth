# Brief: align the Packs and Practice stack with the Passport tile, clean both tiles up

Workdir: this clone, branch `home-align`, from current prod
main (Clear glass home shipped). Zero em dashes anywhere,
including code comments and UI copy.

Sean's direction (2026-12-07 16:36 PT), from the shipped
home on his phone:
1. The Packs and Practice tiles sit in a column to the left
   of the Passport tile. The column's top must align exactly
   with the Passport tile's top, and the column's bottom
   exactly with the Passport tile's bottom. Today they drift.
2. Clean up the Packs and Practice tiles themselves. In
   Sean's words the Packs tile "is like half displayed": its
   content looks squeezed or cut. Give both tiles clean,
   complete interiors: nothing clipped, nothing half shown,
   comfortable padding, a clear title line and one quiet
   status line at most.

Rules:
- The Passport tile's size and treatment do not change:
  155x220 portrait, Clear glass. Two content fixes DO apply
  (Sean, 2026-12-07 16:47 PT): (a) the text spacing inside
  the tile is poor today; give the name, title, level block,
  and PASSPORT word an even, deliberate spacing rhythm.
  Sean's specifics (16:48 PT): the PASSPORT word sits too
  close to the tile's bottom edge, and the level progress
  block sits too close to the seal. Every element gets real
  breathing room: a clear gap under the seal before the
  level block, and proper bottom padding under the PASSPORT
  word, the gaps reading as one even rhythm down the tile.
  Measure the gaps in the capture harness and report them;
  (b) remove the arrow after the PASSPORT word: the whole
  tile is tappable, so no arrow affordance.
- The left column (Packs, gap, Practice) totals exactly the
  Passport tile's height at every home size, tops and
  bottoms flush with it. The two tiles grow to fill that
  height. The gap between Packs and Practice is the standard
  padding used between the other home tiles (the same gap as
  between the Daily hero and this row, and between the two
  columns), not a special value: one gap size across the
  whole home grid. Measure it, do not eyeball it: the
  capture harness must report the bounding boxes and the
  deltas must be zero (within a pixel).
- If the Packs content genuinely cannot fit its half
  cleanly, simplify the content (fewer words, smaller status)
  rather than shrinking type below legibility or letting it
  clip. The tile keeps the Clear glass treatment.
- Nothing else on the home changes: Daily hero, layout
  order, behavior. Home still fits with no scrolling at
  390x844 and 390x700.
- Tests: suite stays green (only the 3 pre-existing sharp
  failures acceptable). Add or update a test if the layout
  math becomes code rather than pure CSS.

Captures: use the game.local Playwright harness pattern
(copies in sibling workdirs, for example
~/workspace/map-game/woe-home-tile-build/shots-home-visual/capture.mjs).
Capture the home at 390x844 and 390x700 in the foreground
and record the measured box deltas in the report. If
Chromium will not run in your sandbox, leave the harness
ready and say so; the check-back runs it on the host.

Deliverables: the change committed in phases on this branch
and pushed to the github remote (if the sandbox blocks git
writes, leave the tree complete and say so), plus
REPORT-HOME-ALIGN.md with the measured deltas and capture
paths. Do not merge or deploy; the check-back does that.
