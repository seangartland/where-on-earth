# Home B report

## Shipped

Clear glass is now the production home treatment. Daily, Packs, Practice,
and Passport use its translucent surfaces, stronger outlines, and text
shadows. There is no backdrop blur.

The Passport tile keeps its 155 by 220 portrait footprint. Its enlarged
seal is at the top, the LEVEL progress block is in the middle, and PASSPORT
is anchored at the bottom.

## Removed

The `homevariant` query switcher and the Frosted and Picture tiles treatments
were removed. The default no-parameter home is Clear glass.

## Verification

The focused home and Passport tests pass. The full suite has 78 passing tests
and the 3 pre-existing failures that cannot load the unavailable `sharp`
dependency. The capture harness now visits the no-parameter home at 390 by
844 and 390 by 700 and records scroll, Passport bounds, canvas brightness,
and page errors.

Chromium cannot launch in this sandbox because its crashpad socket setup is
denied. No new captures were produced here. The harness is ready for the
host check-back to run with `HOME_CAPTURE_HEADLESS=1 node shots-home-visual/capture.mjs`.

Git metadata is read-only in this sandbox, so staging, commits, and the
requested push could not be performed. The working tree is complete.
