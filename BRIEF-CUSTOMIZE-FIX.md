# Brief: fix Customize not loading in the Passport, and the layout push

Workdir: this clone, branch `customize-passport-fix`. Zero em
dashes anywhere, including code comments and UI copy.

Sean's field report (2026-12-07 12:06 PT) on the Customize
rebuild shipped this morning (merge ef4dcbb):

1. Customize DOES NOT LOAD when opened from the Passport.
2. When it did load (his words: when it used to load), it took
   a few seconds and then PUSHED the other content down the
   page, instead of the layout being locked to where the
   content would sit once everything loaded.

Reproduce before you fix. The check-back verified the build
through a capture harness and it passed there, so the failure
lives in a difference between that harness and the real open
path. Drive the REAL flow in the harness: boot the app, open
the Passport the way the app does (the cover Customize pill
fires the 'woe-open-passport' window event; sheet.js and
passport.js are linked by that event because of a past import
cycle, do not reintroduce a sheet to passport import), then
tap Customize, and capture whatever throws or stalls. Signed
in state matters: seed the harness account the way the
existing capture scripts do. Find the actual exception or
missing element; do not guess.

Fixes:
A. Customize opens from the Passport reliably, on the real
   path, signed in. Whatever the root cause is (missing
   container, null data for one of the kinds, an async race),
   fix the cause, not the symptom.
B. No layout push: whatever surface loads async content in
   this flow (the Customize screen itself, and the Passport
   page it sits in if that is where the shift happens) must
   reserve its final layout space up front: fixed or min
   height containers, or a skeleton that matches the final
   geometry, so content appears IN place instead of shoving
   what is below it down the page. Measure it: capture the
   layout before and after load in the harness and show the
   shift is gone (element positions above and below the
   loading region unchanged).
C. A regression test that exercises the real open path as far
   as the test environment allows (open Passport, open
   Customize, assert the grid renders and no error is thrown),
   so a harness-only pass cannot ship this break again.

Also sweep the same async-push pattern on the other Passport
pages while you are in there ONLY if it is the same one-line
class of fix (reserved height on the loading container);
report anything bigger instead of building it.

Deliverables: the fix committed in phases on this branch and
pushed to the github remote (if the sandbox blocks git
writes, leave the tree complete and say so),
REPORT-CUSTOMIZE-FIX.md naming the root cause with the
reproducing evidence, the before and after layout measurement,
and test results (full suite: only the 3 pre-existing sharp
failures acceptable). Captures in the FOREGROUND in
shots-customize-fix/: Customize open in the Passport on the
real path. Do not merge or deploy; the check-back does that.
