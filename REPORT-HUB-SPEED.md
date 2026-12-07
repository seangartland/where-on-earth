# Daily hub speed report

Date: 2026-12-07

## Baseline and waits

The original `render()` displayed the hub shell, then awaited the Sketch
session before it began the flagship request. The harness is configured to
inject 350 ms per account response, so its expected timeline is:

| Time | Original hub state |
| --- | --- |
| 0 ms | Empty Daily shell becomes visible. |
| 0 to 350 ms | `GET /v1/daily/draw/session` blocks card rendering. |
| 350 to 700 ms | `GET /v1/daily/flagship` starts only after Sketch settles and blocks cards again. |
| About 700 ms | Both cards, streak, and final flagship ordering render. |

The first paint did not contain the hub layout. It contained only its empty
container. The two independent account calls formed a 700 ms serial
waterfall at 350 ms per response.

## Change

`daily-hub.js` now immediately builds both cards, today’s Pin state, the
local Sketch session, and the streak from local storage. It starts the
Sketch-session and flagship reads together, then redraws their data only
when both settle. A failed remote read retains the local view.

The flagship response is cached under `where-on-earth-daily-flagship-v1`
with the local date and a 24 hour freshness window. Repeat opens on that day
use the cached ordering before the refresh completes.

Both card slots reserve the final 172 px height from first paint. The remote
flagship choice can change card treatment and order, but cannot move content
down when it arrives.

## Result with 350 ms injected latency

| Metric | Before | After |
| --- | ---: | ---: |
| First paint with final-height card layout | Not available | Immediate, local synchronous work only |
| Remote content complete | About 700 ms | About 350 ms |
| Network dependency | Serial Sketch then flagship | Parallel Sketch and flagship |

`shots-hub-speed/capture.mjs` is the game.local Playwright harness. It
records request times and writes first-paint and completed captures into
`shots-hub-speed/`. This sandbox refuses Chromium before it creates a page,
including a headless run, with `setsockopt: Operation not permitted` from
Crashpad. No image can be honestly generated here; rerun
`node shots-hub-speed/capture.mjs after` in the normal capture environment.

## Verification

`node --check` passed for the changed source and capture harness. The focused
Daily hub and Daily Sketch tests passed. `node --test test/*.test.mjs` passed
75 tests and had the three existing allowed failures: the image-mirror
transcode, upload, and verify-image tests cannot import the missing `sharp`
package.

## Check-back capture verification (2026-12-07)

The capture harness was rerun outside the lane sandbox by the
check-back. It produced `shots-hub-speed/after-first-paint.png` and
`shots-hub-speed/after-complete.png`: the two frames are
layout-identical, with both cards at their final height and the
streak row in place at first paint, so nothing shifts when the
remote data lands. The request log in
`shots-hub-speed/after-timeline.json` shows the flagship and
Sketch session requests starting within 11 ms of each other and
each completing in about 350 ms at the injected latency, which
confirms the parallel fire. Absolute harness times include full
app boot and are not the hub metric; the hub metric is the
700 ms serial waterfall reduced to one 350 ms parallel round.
