# Customize build

Implemented Option A as one immediate-equip Customize screen.

- Seal, Titles, Banners, and Ink are tabs in one shared, three-column grid.
- Every unlocked tap writes the full existing loadout payload immediately. A failed write restores the prior selection.
- The live 56px strip shows the current seal, name, title, and banner. Ink replaces this with its current color chip.
- Locked options remain disabled and carry their existing unlock conditions. Selected tiles receive the gold ring and check.
- The compact close control now closes back to the Passport. The existing loadout-change event refreshes the Passport identity and the Draw ink mirror remains synchronized.

## Verification

`node --test test/customize-build.test.mjs` passes. The full `node --test test/*.test.mjs` run has the three pre-existing failures caused by a missing `sharp` package. The first run also exposed an unsuitable browser-global import in the new test, which was corrected before the focused passing run.

## Captures

`scripts/capture-customize-build.mjs` produces the requested foreground 390 by 700 Banners and Ink screenshots in `shots-customize-build/` with a deterministic progression fixture.

The lane sandbox could not start Chromium (crashpad socket permission), so the check-back ran `node scripts/capture-customize-build.mjs` on the host on 2026-12-07 and visually verified both captures:

- `shots-customize-build/banners-390x700.png`: Banners tab at 390 by 700, 9 banner tiles fully above the fold with a fourth row starting, equipped True Navy carries the gold ring and gold check, locked tiles show their Earn conditions, slim equipped strip on top, no Save button.
- `shots-customize-build/ink-390x700.png`: Ink tab reads cleanly, equipped Gold carries the gold ring and check, locked inks show Reach Level and Earn conditions, ink strip shows the current gold chip, no Save button.

Check-back suite run: 412 tests, 409 pass, only the 3 pre-existing sharp failures (image-mirror transcode, upload, verify-image). Note: running the suite regenerates assets/draw-targets.json, assets/draw-targets-small.json and REPORT-POOL2.md as a side effect; those files are not part of this change and were reverted before merge.
