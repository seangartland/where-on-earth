# Customize Passport fix

## Root cause and reproduction

Customize itself rendered correctly in the old capture because that capture
called `openCustomizerSheet()` directly. It created the account sheet after
the Passport overlay, so the sheet was the last sibling in `#game` and drew
on top.

The real signed-in route is different. Opening Account creates the account
sheet, Profile closes it and dispatches `woe-open-passport`, and then the
Passport cover's Customize button reopens that existing sheet. Both screens
use their DOM order at the same overlay layer. The pre-existing account sheet
was still before the Passport, so its new Customize DOM rendered behind the
Passport and looked as if the button had stalled. There is no sheet-to-
Passport import.

`shots-customize-fix/capture.mjs` drives that path: signed-in Account, Profile,
event-driven Passport, then Customize. It records page errors and fails unless
the Customize grid renders.

The fix re-appends the existing account sheet to `#game` immediately before
opening Customize. That makes it the top overlay regardless of which route
created it. The Passport event link remains unchanged.

## Layout reservation

Two asynchronous regions now reserve their final space before profile data
returns:

- The Passport cover identity slot has a 173px minimum height, reduced to
  159px at 700px tall. Its page-edge controls therefore retain their position
  while the identity fetch finishes.
- Customize immediately renders a same-geometry loading skeleton in a panel
  locked to the available sheet height. The title, grid, and panel bounds stay
  fixed while the Customize profile request is pending.

The capture deliberately delays the Customize progression response for 500ms,
records `panelTop`, `panelBottom`, `headingTop`, and `gridTop` before and after
the response, and requires every delta to be below 0.1px. This is the before
and after measurement contract in `shots-customize-fix/result.json`.

The foreground capture command was run here, but Chromium could not launch:
its crashpad process was denied `setsockopt` with `EPERM` and exited with
`SIGTRAP` before a page existed. Consequently no PNG or measured JSON is
claimed from this sandbox. The checked-in harness writes
`shots-customize-fix/passport-customize-390x700.png` and `result.json` when
run in an environment that permits Chromium.

The other Passport pages were reviewed. Their asynchronous Friends content is
on its own full page with no below-cover content to push. No same one-line
reserved-height change was needed there.

## Regression coverage and checks

- Added `test/customize-passport-path.test.mjs`, which protects the Passport
  event wiring, existing-sheet promotion, loading renderer, and foreground
  harness path.
- `node --check src/account/sheet.js`
- `node --check shots-customize-fix/capture.mjs`
- Focused Customize tests: 2 passed, 0 failed.
- Full suite: 76 passed, 3 failed. The only failures are the three accepted
  pre-existing image-mirror tests because `sharp` is not installed:
  `image-mirror-transcode`, `image-mirror-upload`, and
  `image-mirror-verify-image`.

The suite also regenerated `REPORT-POOL2.md`, `assets/draw-targets.json`, and
`assets/draw-targets-small.json`. They are unrelated generated artifacts. The
sandbox denies all `.git` writes, including the index lock needed to restore
them, commit the fix, or push. They remain as uncommitted suite side effects.

## Check-back addendum (2026-12-07)

The check-back ran the foreground harness itself. First run: Customize opened
on the real path with no page errors and the grid rendered, confirming the
root cause fix, but `gridTop` still moved from 222 to 235 (13px), so the
layout reservation was not yet complete. Cause: the loading skeleton tab
placeholders were 26px tall while the real tab buttons are min-height 39px.
The check-back set the placeholder height to 39px in `src/styles/game.css`.
Second run passed in full: no errors, grid rendered, and every measured
delta was 0 (panelTop 54, panelBottom 686, headingTop 85, gridTop 235, before
and after). The passing capture and measurements are in
`shots-customize-fix/passport-customize-390x700.png` and
`shots-customize-fix/result.json`. Full suite re-run by the check-back: 411
passed, 3 failed, the same three pre-existing sharp image-mirror failures.
The unrelated generated files were restored before commit.
