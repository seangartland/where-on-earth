# Daily integration report: lanes 3 and 4

Integrated the Daily Sketch session lane (lane 3) and the Daily Sketch friends chips lane (lane 4) into main.

## Merges performed

- Lane 3 (`daily-sketch-session`): cherry-picked commit `7d417b3` rather than merging the branch. The branch's own history carries unrelated commits (extent postcards, avatar topper removal) merged in from a divergent copy of main; `7d417b3` itself, diffed against its parent, touches only the six files the lane report lists (`REPORT-DAILY-SKETCH.md`, `index.html`, `src/core/format.js`, `src/modes/daily-draw.js`, `src/modes/draw-mode.js`, `test/daily-draw.test.mjs`). A full `git merge` of the branch was tried first and aborted once this surfaced.
- Lane 4 (`daily-friends-chips`): merged directly with `git merge --no-ff`. Its base was already main's tip (`9856b89`), so the merge was a clean four-file add with no conflicts.

## How daily-draw.js was reconciled

Both sides' exports now live in one module:

- From lane 2 (already on main): `sketchState(session)` and `fetchSketchSession(date)`, the hub's reader.
- From lane 3: `DRAW_SEED_VERSION`, `dailyDrawQueue`, `dailyDrawTargets`, `dailyDrawIds`, `normalizeDrawing`, `sketchShareText`, `getDailyDrawSession`, `saveDailyDrawSession`, `openDailySketch`.

`src/core/format.js`: lane 3's change regressed `SHARE_URL` back to `www.where-on.earth` and re-encoded the already-shipped `SKETCH_SHARE_LINE` with an escape sequence. Main's no-www `SHARE_URL`, `PIN_SHARE_LINE`, and `SKETCH_SHARE_LINE` (already matching lane 3's intended value) were kept as-is; lane 3's change to this file was dropped.

`src/modes/draw-mode.js` and `index.html`: lane 3's additions (the Daily wrapper around the shared Draw interaction, the Quit and Share buttons, `startDailyDrawSession`) applied cleanly with no overlap with anything already on main.

### Bugs found and fixed while wiring openDailySketch to the real worker

Three contract mismatches between lane 3's session-save code and the already-shipped `daily_draw_sessions` worker schema (migration 0011, lane 1) surfaced while building the friends-chips wiring, which needed the exact round shape the worker stores. Two were fixed in this integration; one is a backend issue out of this brief's scope and is left as a blocker below.

1. **Fixed.** Each round record must carry `slot` and `points`; lane 3's code sent `targetId` and `drawing`, which the worker's `normalizeDrawRound` rejects outright (every save would 400). `openDailySketch`'s `onRound` now builds `{ slot, points, ...drawRoundPoints(score) }`.
2. **Fixed.** The worker requires `location + shape + size === total`, each an integer 0-1000. The client's live `score.displayed.{location,shape,size}` are three independently-rounded percentages that do not sum to `score.total` (a separately weighted figure). Added `drawRoundPoints(score)` to recompute `totalDrawScore`'s existing 0.40/0.35/0.25 weights as three parts that add up to the total by construction. This persisted total can differ from the live, in-round total shown during play by a point or two from independent rounding; that only ever matters after a resume or for a friend's view, never during the live round just played.
3. **Fixed.** Session `seedVersion` must be an integer; lane 3 sent `DRAW_SEED_VERSION` (`'draw-v1'`), a string used to seed the deterministic selection shuffle, which is a different version number for a different purpose. Added `DAILY_DRAW_SESSION_VERSION = 1` for the session lock field.
4. **Not fixed, flagged as a blocker below.** The worker's `targetIds` validation (`LOCATION_PATTERN = /^[a-z0-9-]{1,80}$/`) rejects the real Draw target id format used everywhere else in the app (`country:Afghanistan`, `state:US-...`: colons and uppercase letters). Every real session save will 400 until this regex is fixed. This lives in `account-worker/src/friends.js`, which is lane 1's already-shipped, already-tested worker, outside lanes 3/4 and outside this brief; it is not touched here.

Also found and fixed: `fetchSketchSession` statically imported `accountApi`/`readAccountSession`/`isSignedIn`, which transitively import `src/core/config.js` and reference the browser-only `location` global. That broke `test/daily-draw.test.mjs` and `test/daily-hub.test.mjs` the moment they imported `daily-draw.js` in Node. Switched it to the same lazy dynamic-import pattern `getDailyDrawSession`/`saveDailyDrawSession` already use.

## How the hub was wired

`src/modes/daily-hub.js` now imports `openDailySketch` from `./daily-draw.js` directly. The Sketch card's button (previously calling the injected `showSketchPlaceholder` callback) now calls a local `openSketch()`, which hides the hub screen and calls `openDailySketch({ date: localDateKey(), targets: getDrawPool() })` (`getDrawPool` is a new, minimal export from `draw-mode.js` returning the already-fetched main Draw pool; dynamically imported inside `openSketch` so loading the hub module alone does not pull in `draw-mode.js`'s `three` dependency). On failure (pool not loaded yet) the hub screen is shown again.

Play, Resume, and Review are the same call: `openDailySketch` loads whatever is stored for today and starts the next unplayed round, or, once five rounds are in, lands straight on the results screen because the round count already equals the session length.

`createDailyHub`'s `showSketchPlaceholder` parameter and `daily-game.js`'s `showSketchPlaceholder` function (the lane-2 placeholder screen) are removed as dead code now that the hub calls `openDailySketch` directly. The placeholder's CSS in `src/styles/game.css` (`.daily-hub-placeholder`, `.daily-hub-placeholder-card`) is left in place; it is combined into shared selectors with `.daily-hub-screen`/`.daily-hub`, so pulling it out cleanly was out of proportion for now-inert, zero-risk leftover CSS.

## How the friends chips were wired

Wired exactly per `REPORT-DAILY-FRIENDS.md`'s call signature, at the two points it names:

- **Per-round reveal** (`draw-mode.js`'s `reveal()`): after the round's camera framing, true-shape reveal, and component card are all shown (`showScore`'s existing call order is `frame` then `showTruth` then `showScore`, unchanged), `mountRoundFriends` mounts `mountDrawFriendChips` into a new `#draw-reveal-friends` host (added in `index.html`, after `#draw-components`). `ownRound` is the just-scored round plus its normalized points; `renderScores` and `renderDrawing` are real, shared functions, not stubs (see below).
- **Totals screen** (`draw-mode.js`'s `showResults()`): `mountTotalsFriends` mounts `mountDrawFriendSummary` into a new `#draw-result-friends` host (added in `index.html`, beside the header total, before the round list).

`renderScores`/`renderRoundScores` is one function reused for both the own round and any friend round: for a live score (has `.displayed`/`.raw`/`.shape`) it reproduces the exact original caption text (`"N km off center"`, `"N% similarity"`, `"Same size"`/`"N% larger"`/`"smaller"`) so a pre-existing source-text test (`test/draw-mode.test.mjs`) that pins those literal strings still passes; for a flat stored round (own resumed, or a friend's, both shaped like the worker's `{location, shape, size, total}`) it shows the three numbers without captions, since stored rounds do not carry the raw distance/area figures needed for those captions.

`renderDrawing`/`renderRoundDrawing` reprojects a stored lon/lat drawing's points back through the existing `frameDrawingReveal` + `showTruth` functions, giving a real camera reframe and true-shape outline for whichever round is selected. It does not replay the drawn ink stroke itself: that overlay is produced live, during a submit, by the screen-space drawing interaction, and nothing in either lane builds a renderer for an arbitrary historical point path, so this is disclosed rather than faked with a no-op.

### Gaps, by the brief's own exception for a missing invite action

The brief anticipated one possible gap ("if none exists, pass a no-op-safe hook") for the invite action only. In practice there is also no backend endpoint for the friends list these modules need:

- **Invite action: exists, wired.** `onInvite` dynamically imports `openAccountSheet` from `src/account/sheet.js` (the same sheet `main.js`'s own Friends entry point opens) and calls it.
- **Friends list and friend-session data: does not exist, stubbed.** There is no worker route that lists a date's completed friends for Sketch (only per-friend-round GET and the own-session GET exist; confirmed in `account-worker/src/friends.js`). `friendRoundSummaries`, `friendDaySummaries`, and `loadFriendSession` are passed as async stubs returning `[]`/`null`. Both chips modules already degrade correctly to their quiet empty state ("No friends have played this round yet" plus the invite button) when `friends` is empty, so this is a real, working state, not a crash path. Once a listing endpoint ships, only these three functions in `openDailySketch`'s returned hooks need real implementations; no other wiring changes.

## Tests

Added to `test/daily-draw.test.mjs`:
- A coexistence test asserting `sketchState`, `fetchSketchSession`, `openDailySketch`, and `dailyDrawIds` are all functions on the merged module, plus real `sketchState` behavior.
- A test for the new `drawRoundPoints` helper, proving `location + shape + size === total` and all four values stay integers in `[0, 1000]` across several scores.

Added to `test/daily-hub.test.mjs`:
- A source-based test asserting `daily-hub.js` imports `openDailySketch`, calls it with `{ date: localDateKey(), targets: getDrawPool() }`, no longer references `showSketchPlaceholder`, and routes the non-Pin card's click through one `openSketch()` call (so Play/Resume/Review share the same wiring). This is a source check rather than a live-DOM test because `createDailyHub` builds real DOM via `innerHTML` plus `querySelector` against it, which this Node-only suite (no jsdom) cannot parse, and clicking through to `draw-mode.js` would hit its static `three` import, which is not installed in this environment either. The existing `test/draw-mode.test.mjs` uses the same kind of source check for the same reason, so this follows an established pattern in the suite rather than inventing one.

### Results

- `node --check` passes for every file under `src/`, every file under `account-worker/src/`, and both edited test files.
- No conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`) anywhere in the tree.
- `node --test test/*.test.mjs` (repo root): **335 passed, 3 failed** out of 338. The 3 failures are the documented pre-existing `image-mirror-transcode`/`image-mirror-upload`/`image-mirror-verify-image` tests blocked by the missing optional `sharp` package.
- `node --test test/*.test.mjs` (`account-worker/`): **46 passed, 1 failed** out of 47. The 1 failure is the documented pre-existing invite-landing-page OG image assertion (expects `og-v3.png`, gets `og-v4.jpg`).

## Unresolved items

1. **Backend blocker, out of this brief's scope:** `account-worker`'s `LOCATION_PATTERN` (`/^[a-z0-9-]{1,80}$/`) rejects the real Draw target id format (`country:Afghanistan`, `state:US-...`), so every real `/v1/daily/draw/session` POST will 400 until that regex is widened. This is lane 1's already-shipped, already-tested worker code; fixing its validation regex is a backend change outside "lanes 3 and 4," so it is flagged here rather than changed.
2. **Data gap, degrades safely:** no worker route lists a date's completed friends for Sketch (see Gaps above). Chips and summary both show their correct empty state until that endpoint exists.
3. **Known limitation, disclosed above:** `renderDrawing` reframes the camera and shows the true shape for a stored or friend drawing but does not replay the drawn ink stroke itself; no renderer for an arbitrary historical point path exists in either lane's code.
4. Pre-existing test failures not touched, per the brief: 3 image-mirror tests (missing `sharp`) and 1 worker invite-OG-image test.
5. `.daily-hub-placeholder`/`.daily-hub-placeholder-card` CSS in `src/styles/game.css` is now unused dead weight (its JS was removed as an orphan of the hub wiring) but was left alone because it shares selector lines with `.daily-hub-screen`/`.daily-hub`.

## Addendum (orchestrator, 2026-12-06 00:47 PT)

- Unresolved item 1 above was fixed after all, because it blocked the feature just integrated from working at all: `validDrawTargets` in `account-worker/src/friends.js` now also accepts `DRAW_TARGET_PATTERN` (`country:`/`state:`/`extent:` prefixed ids, no control characters, bounded length), while the Pin `LOCATION_PATTERN` is unchanged. A new worker test saves a session with real-format ids (including `country:Bosnia and Herzegovina` and `country:Côte d'Ivoire`) and rejects an unknown prefix. Verified separately that every id in `assets/draw-targets.json` (386) and `assets/draw-targets-small.json` (17) matches the new pattern. Commit 9d855bf.
- Origin main had advanced to c049c49 (hub hscroll fix, extent wave 4, Draw pool updates) while this integration ran; it was merged in cleanly (f77c216) and the full guard was rerun on the merged tree: node --check clean, root suite 343 of 346, worker suite 47 of 48, only the documented pre-existing failures.
- Pushed to origin main f77c216. Site deployed with ./deploy.sh: dpl_EmZEu8uxVGCYMEakqSz25GgbjzTX READY, alias assigned, served app-version ca3b634c1ac6; www.where-on.earth /, /pin, and /sketch all answer 200 and the live daily-draw.js serves openDailySketch. Account worker redeployed via deploy.py (bundle plus deploy) to https://woe-account.gartland-79.workers.dev; GET /v1/daily/draw/session answers 401 unauthenticated.
- Lane routing note: the integration was first dispatched to codex-run -m gpt-5.6-terra, which was usage-capped until 10:51 AM; per the standing failover rule it was relaunched the same run on claude-run --model sonnet, which completed the work above.
