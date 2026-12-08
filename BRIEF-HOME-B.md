# Brief: build home variant B (Clear glass) as the real home screen

Workdir: this clone, branch `home-passport-tile`. Zero em
dashes anywhere, including code comments and UI copy.

Sean picked variant B, Clear glass (2026-12-07 15:21 PT),
from the design options in MOCKUP-HOME.md. The variant code
is already in this tree, switchable by ?homevariant=a|b|c,
uncommitted because the design lane's sandbox could not
write .git.

Your job: make B the production home and remove the rest.
- The Clear glass treatment becomes the only home: every
  home tile (Daily, Packs, Practice, Passport) carries B's
  light transparency, no backdrop blur, with its stronger
  outlines and text shadows, so the live globe reads through
  all four tiles.
- The Passport rearrangement ships with it: enlarged seal on
  top, level progress (LEVEL, gold bar, XP to go) in the
  middle, PASSPORT word at the bottom, portrait footprint
  unchanged at 155x220.
- Delete the variant switcher and the A and C treatments
  entirely; no ?homevariant parameter remains in production
  code, and the default home (no parameter) is B.
- Nothing else about the home changes: layout, order,
  content, and behavior stay as they are.

Verify: run the capture harness
(shots-home-visual/capture.mjs, adapted so the no-parameter
home is what gets captured) and confirm the default home
matches the B captures, fits with no scrolling at 390x844
and 390x700, and throws no page errors. If Chromium will not
run in your sandbox, say so in the report and leave the
harness ready; the check-back reruns it on the host.
Full suite: only the 3 pre-existing sharp failures
acceptable.

Deliverables: the change committed in phases on this branch
and pushed to the github remote (if the sandbox still blocks
git writes, leave the tree complete and say so),
REPORT-HOME-B.md summarizing what was removed, what shipped,
and the verification. Do not merge or deploy; the check-back
does that.
