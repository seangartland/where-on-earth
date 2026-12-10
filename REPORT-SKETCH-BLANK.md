# Report: Sketch loading state

## Changed files

- `src/modes/daily-hub.js`: Sketch now keeps the Daily hub visible from the
  tap through pool/session loading. Its card changes to `Loading Sketch…`,
  its action changes to a disabled `Loading…` button, and a loading guard
  ignores duplicate taps. If opening fails, the normal card is restored and
  the user remains on today's hub. Successful opening still lets `nextRound`
  hide the hub when the round UI is ready.
- `src/modes/draw-mode.js`: draw-pool fetches use an `AbortController` with a
  15-second timeout. Failed, aborted, and non-OK requests are removed from
  `poolLoads`, so a later Sketch tap starts a fresh request instead of using
  an empty cached pool.
- `test/daily-hub.test.mjs`: extends the Node-harness wiring coverage for the
  visible loading state, disabled action, duplicate-tap guard, and removal of
  the premature hide.
- `test/draw-pool-loading.test.mjs`: covers the timeout signal and retryable
  cache behavior expressible by this Node-only harness.

## `/sketch` on a slow network

1. The deep link opens the rendered Daily hub.
2. It immediately shows the Sketch card's `Loading Sketch…` state and a
   disabled `Loading…` action. The hub stays over the globe, so there is no
   bare-globe state and no second request from tapping again.
3. While the 4.7 MB pool downloads and the normal daily-session calls run,
   that loading state remains visible.
4. When the pool and session succeed, `nextRound` hides the hub and shows the
   first Sketch round.
5. If the pool stalls, it is aborted after 15 seconds. If it or session setup
   fails, the hub remains visible and its normal Sketch action is restored.
   A later tap retries the pool request.

## Verification

`node --test test/*.test.mjs` actual result: 88 tests total, 85 pass, 3 fail,
0 skipped, 0 todo. The three known failures are
`image-mirror-transcode.test.mjs`, `image-mirror-upload.test.mjs`, and
`image-mirror-verify-image.test.mjs`; each fails because the environment does
not have the `sharp` package required by image-mirror tooling.

The existing Node suite has no DOM parser for `createDailyHub`, and importing
`draw-mode.js` directly requires the unavailable browser-side `three`
dependency. The new/extended tests therefore verify the relevant source
wiring. The behavior was additionally verified by tracing the successful and
failure paths: the hub is no longer hidden by `openSketch`; only `nextRound`
hides it after a session starts; failed pool promises delete their cache entry.
