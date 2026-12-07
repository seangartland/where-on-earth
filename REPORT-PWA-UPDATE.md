# PWA self-update report

## Build id

`deploy.sh` now calculates a 12-character SHA-256 build id after asset and
module URL versioning. Its input is the deploy-ready `index.html` with both
stamp tags excluded, every shipped `src` file, and `sw.js`. The script stamps
the id into `meta[name="app-build"]` and writes `version.json` as
`{ "build": "<id>" }`. Plain checkouts retain the `DEV` meta value.

`/version.json` is served with `Cache-Control: no-cache, no-store,
must-revalidate`.

## Client watch

`src/main.js` creates the watch next to service-worker registration. It fetches
`/version.json` with `cache: 'no-store'` on boot, when the document becomes
visible, and after an error or unhandled rejection that can represent a failed
module load. Failed version requests are ignored. A new build reloads silently
once, protected by the `woe-update-reloaded-<buildId>` session-storage key.
The older unguarded HTML and `assets/version.txt` cache-buster was removed.

The tiles-only service worker is unchanged. The update path does not clear
local storage or Cache Storage.

## Mid-round deferral

The watch treats `guess`, `reveal`, `draw`, and `draw-reveal` as active round
modes. A detection in one of these modes is retained in memory. The existing
render loop asks the watch to release that pending build as soon as
`state.gameMode` leaves an active round, covering menus, hubs, and result
screens without an update prompt.

## Verification

Focused watch tests passed with `node --test test/update-watch.test.mjs`:
matching build, reload once, session guard, failed fetch, and deferred reload.
`node --check src/main.js` and `git diff --check` passed. The full
`node --test test/*.test.mjs` suite produced 71 passes and the three accepted
pre-existing image-mirror failures. Each failure is caused by the missing
`sharp` package.

Dry deployment evidence used `DEPLOY_DRY_RUN=1` and a temporary deploy output:

```
Build id: e16816a83504
dry-client-build=e16816a83504
dry-version-build=e16816a83504
```

The suite regenerates `REPORT-POOL2.md`, `assets/draw-targets-small.json`, and
`assets/draw-targets.json`. Those test-generated changes were restored from
`HEAD`. This workspace's Git metadata is read-only, so it cannot create the
Git lock required to commit or push.
