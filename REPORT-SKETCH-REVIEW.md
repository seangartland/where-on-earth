# Report: Daily Sketch Review button (flashes empty globe, bounces to hub)

## Root cause

`openDailySketch` (`src/modes/daily-draw.js`) is called with `targets:
getDrawPool()` from the hub's `openSketch()` (`src/modes/daily-hub.js`).
`getDrawPool()` read a plain `Map` (`pools`) that `draw-mode.js` only
populates once its boot-time `fetch('assets/draw-targets.json')` resolves.
That file is 3.95 MB. `window.__booted` (and the Daily hub, which has no
dependency on the pool) is reachable well before that fetch settles, so a
tap on Play, Resume, or Review that lands while the pool is still in flight
called `getDrawPool()` and got `[]` back.

With an empty `targets` array, `openDailySketch` cannot resolve any of the
five stored target ids, so `selected.length !== DAILY_DRAW_ROUNDS` and it
throws `Error('Sketch targets are unavailable')`. The hub's `openSketch()`
already hid the hub screen before awaiting the call (so the bare globe
shows for an instant), then its `catch` set `screen.hidden = false`,
bouncing back to the hub with no indication of what happened. Pin's Review
has its own `reviewPin` path and never touches the draw pool, so it was
unaffected, matching Sean's report.

This is a genuine race, not a data-shape defect: the round shapes named as
suspects in BRIEF-SKETCH-REVIEW.md (`{slot, points, location, shape, size,
total}`, no nested `score`, `completedAt` as the server's raw epoch-ms
integer) all passed cleanly through `openDailySketch` once the pool was
present, in both a local-only and a signed-in/server-row configuration.

## Evidence

`scripts/repro-sketch-review.mjs` (Playwright, `game.local` routed to this
checkout's files, `/opt/meta-chromium/chrome`) seeded a completed Sketch
session in the production row shape and tapped the hub's Review button
under three conditions:

- **Pool loaded, signed-in server row** (the shapes named as suspects):
  Review opened correctly (`resultScore: "4,083"`, `resultLabel: "Sketch
  complete"`). This rules out the round-shape suspects.
- **Pool permanently unavailable** (fetch aborted): Review bounced back to
  the hub exactly as Sean described - `hubHidden: false, drawResultsHidden:
  true` after the tap, nothing shown in between. `openDailySketch` called
  directly with `targets: []` throws `Error: Sketch targets are
  unavailable` at `daily-draw.js:326`.
- **Pool merely slow** (same 3.95 MB file, fetch delayed 1.5s before
  tapping Review): before the fix this is the same failure as the
  permanent case; after the fix (below) Review waited for the pool and then
  opened correctly.

Screenshots are in `shots-sketch-review/` (`scenario2-*` is the bounce,
`scenario3-after-390x844.png` is the fixed wait-then-open).

## The fix

**`src/modes/draw-mode.js`**: the pool loader now keeps the in-flight
`fetch(...).then(...)` promise per source in a `poolLoads` map.
`getDrawPool(source)` returns the already-loaded pool immediately if it has
settled, otherwise awaits the same promise instead of reading the Map
mid-flight. A genuine fetch failure still resolves to `[]` (via `.catch(()
=> [])`), so the existing "stay on the hub" fallback for a true failure is
unchanged; only the empty-while-loading race is closed.

**`src/modes/daily-hub.js`**: `openSketch()` now does `targets: await
getDrawPool()` instead of a synchronous read.

**`src/modes/daily-draw.js`** (the guard the brief asked for): a completed
day reopened through Review reaches `draw-mode.js`'s immediate-results
branch, which unconditionally called the `onResults` hook the same as a
natural finish. That hook re-saves the session (overwriting the original
`completedAt`), re-runs `finishStreakForDate`, and re-runs
`awardSketchPostcards` on every Review open - a live duplicate-write bug
independent of the bounce, confirmed by counting `POST
/v1/daily/draw/session` calls in the harness (nonzero before, `0` after).
`openDailySketch` now computes `alreadyComplete` from the stored session
before building the hooks, and `onResults` returns immediately when it is
already true. Play, Resume, and a genuine first-time finish are unaffected
since `alreadyComplete` is only true when the session was already complete
before this open.

No UI copy changed, so no em dashes were introduced or removed.

## Tests

`test/daily-draw.test.mjs` gained two tests:

- Drives the real `openDailySketch` with a completed stored session in the
  production row shape and asserts it does not throw before the
  draw-mode.js hand-off (the one acceptable rejection there is the
  `Cannot find package 'three'` import failure, same carve-out
  `daily-draw-save-e2e.test.mjs`'s `openUntilDrawMode` already documents,
  since `draw-mode.js` cannot load under node).
- Confirms the `alreadyComplete` guard source is present and gates
  `onResults`.

`test/daily-hub.test.mjs`'s existing wiring check was updated to match the
new `await getDrawPool()` call.

Full suite: `node --test test/*.test.mjs` - 423 tests, 420 pass, 3 fail.
The 3 failures are the pre-existing `image-mirror-transcode`,
`image-mirror-upload`, and `image-mirror-verify-image` tests, which fail
because the `sharp` package is not installed in this environment; confirmed
unrelated and pre-existing.

## Verification

- `node --test test/*.test.mjs`: as above.
- Playwright harness (`scripts/repro-sketch-review.mjs`, run in the
  foreground, headless Chromium with the SwiftShader WebGL args this repo's
  other capture scripts use): all three scenarios above pass post-fix,
  including the slow-pool race that reproduced the original bug.
- Did not run the 390x844 game.local hub/review capture pattern beyond what
  this harness already produces in `shots-sketch-review/`; those
  screenshots are the requested captures.

## Deliverables

- Fix committed in phases on `sketch-review-fix` and pushed.
- This report.
- Not merged or deployed, per the brief.
