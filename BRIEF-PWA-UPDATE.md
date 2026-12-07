# Brief: self-updating app, the FFO pattern brought to Where on Earth

Workdir: this clone, branch `pwa-self-update`, based on current
prod main. Zero em dashes anywhere, including comments and the
report.

## Background

FFO shipped this on 2026-11-27 and it works: every deploy carries
a build id, /version.json is served uncached, and the client
checks the running build against the latest on open, on returning
to the foreground, and when a chunk fails to load, reloading
itself at most once per new build (a sessionStorage guard stops
reload loops). Where on Earth has none of the watch: its service
worker (sw.js) is deliberately tiles-only and never touches game
code, and src/main.js registers it with a bare register call.
HTML is already served no-store via vercel.json, and deploy.sh
already content-versions assets and rewrites index.html's
main.js?v= hash. What is missing is the build id plumbing and
the client watch.

## Build

1. Build id: deploy.sh computes a single build id for the deploy
   (a hash over the deployed entry set; the existing MAIN_JS_HASH
   machinery is the obvious source, or a dedicated hash of
   index.html plus the versioned module list, your call, stated
   in the report). deploy.sh writes version.json into the deploy
   output: { "build": "<id>" }. vercel.json serves /version.json
   with Cache-Control no-cache, no-store, must-revalidate.
   The same id is visible to the running client (bake it into
   index.html during the deploy rewrite step, e.g. a meta tag or
   a window global the deploy sed already knows how to stamp;
   in a plain checkout it falls back to a dev value that never
   matches, and the watch treats an unreachable version.json as
   no news, never as an update).
2. Client watch, in src/main.js near the service worker
   registration: fetch version.json with cache no-store on boot,
   on visibilitychange to visible, and on a failed dynamic import
   or module load error. If the fetched build differs from the
   running build, reload once per build id: sessionStorage key
   woe-update-reloaded-<buildId>; if that key is already set,
   never reload again for that id (loop guard, same as FFO).
3. Mid-round deferral (Where on Earth adaptation, not in FFO):
   if a game round is actively in progress when an update is
   detected, do NOT reload mid-round. Remember the pending build
   and reload as soon as the player is back at a menu, hub, or
   results surface. Use the app's existing screen or mode state
   to tell the difference; keep the mechanism small and state it
   in the report.
4. Hard limits: sw.js stays tiles-only (do not cache game code,
   do not change its fetch scope). Never clear localStorage or
   Cache Storage as part of an update. No UI banner or prompt;
   the reload is silent, like FFO.

## Verification

- Unit tests for the watch logic: matching build does nothing;
  new build reloads once; the guard blocks a second reload for
  the same id; a fetch failure does nothing; a mid-round detection
  defers and then fires on returning to a menu state. Extract
  pure helpers so this is testable without a browser.
- Full suite `node --test test/*.test.mjs`: only the 3
  pre-existing sharp image-mirror failures acceptable.
- deploy.sh dry evidence: run the versioning portion in a scratch
  copy and show version.json emitted with the same id the client
  would read from index.html.
- Commit in phases, push to the github remote. No deploy; the
  orchestrator merges and deploys, then proves the live
  version.json matches the served build.

## Deliverable

REPORT-PWA-UPDATE.md in this workdir: the build id mechanism,
where the watch lives, the deferral rule as implemented, test
results, and the dry-run version.json evidence.
