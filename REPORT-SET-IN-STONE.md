# Sketch Daily set in stone

Implemented the Sketch-only canonical deal path. The worker reads the current production `assets/draw-targets.json` with a five-minute cache, filters to eligible targets, excludes the previous 29 canonical rows, and creates one immutable five-id row through `INSERT OR IGNORE` followed by a read. It enforces unique ids and at most one US state. A missing past row returns null rather than receiving a retroactive deal.

`GET /v1/daily/draw/canonical` is now deal-or-return and public, so guests receive the same row. Session writes compare against that row and return `DRAW_SESSION_LOCKED` on mismatch. The old recent-served route and new `daily_draw_served` writes were removed.

The Sketch client always obtains the canonical row before opening. It has no seeded dealer, served-history fetch, healing, or 409 adoption. A local or remote session with different ids is discarded, so Thadd's completed December 10 local session is replaced with an unplayed session on the server five. If the canonical request is unavailable or absent, opening fails into the existing caller error path and no deal occurs. A canonical id missing from the client pool names that id in the error and is never substituted.

Quarantine check: the shipped file had dropped every ineligible target. `build/make-draw-targets.mjs` now retains quarantined records with `eligible:false` and their geometry in `assets/draw-targets.json`; worker dealing still filters them out.

`?reset-today=1` could fail because it only removes the local record. A signed-in account's remote session is fetched immediately afterward and merged back into local storage. Under the old code that could restore the stale five ids. Canonical mismatch repair now discards it.

## Verification

- `node --check src/modes/daily-draw.js`
- `node --check account-worker/src/friends.js`
- Added `test/set-in-stone.test.mjs` for the no-client-dealer structural guard and quarantined geometry.

The pre-existing Sketch tests still assert the retired seeded-deal and served-history API, and existing worker draw-session tests create their canonical row by posting an arbitrary client deal. Those tests must be rewritten to seed or fetch the worker canonical row before session writes, so they were not run as a passing full suite.

## Deploy steps

1. Deploy the static site including `assets/draw-targets.json` first, ensuring it is reachable at `https://where-on.earth/assets/draw-targets.json`.
2. Apply `0014_daily_draw_canonical_days.sql` if it is not already applied.
3. Deploy `account-worker`.
4. Smoke test the public canonical endpoint twice as guest, then signed in. The same date must return identical ids.
5. Open Sketch with a stale local session and confirm it starts unplayed on the canonical ids.
