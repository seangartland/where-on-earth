# Canonical Sketch report

## Mechanism

`daily_draw_canonical_days` is a small, date-keyed table containing exactly
the first new session's five `target_ids` and its creation time. A dedicated
table fits the worker's retention pattern better than deriving from the
earliest session: sessions are pruned, while a canonical day must remain
readable after that pruning.

`GET /v1/daily/draw/canonical?date=YYYY-MM-DD` is public and returns only
`{ date, targetIds }`. It exposes no account information, so signed-out
players use the same canonical day. The client opens Sketch in this order:

1. Its own stored session target ids.
2. The worker's canonical ids.
3. The existing locally seeded deal, only when no canonical day exists or
   the canonical read is unavailable.

The existing seed algorithm, historical no-repeat behavior, and friend
pairing by target id were not changed.

The first writer uses `INSERT OR IGNORE` followed by a read. Concurrent
first opens therefore converge: the losing writer receives the winning ids
as `DRAW_SESSION_LOCKED`, and the client adopts them before handing play to
Draw mode. Existing personal sessions are read before the canonical insert
and continue to win for their owner.

If a canonical id has since left the pool, `openDailySketch` passes it
through the same `healSessionTargetIds` path used for unfinished sessions.
Missing slots receive deterministic substitutes and no unavailable target is
passed to Draw mode. A completed stored session remains unchanged, as before.

## Changed files

- `account-worker/migrations/0014_daily_draw_canonical_days.sql`
- `account-worker/src/friends.js`
- `account-worker/src/index.js`
- `account-worker/test/migrations.test.mjs`
- `src/modes/daily-draw.js`
- `test/daily-draw-save-e2e.test.mjs`
- `build/make-draw-targets.mjs`

The target builder now has a short quarantine guard note: midday pool
deploys are safe for started and canonical Sketch days only because those
ids are preserved outside the current pool.

## Verification

- Targeted client suites: 2 test files passed, `daily-draw.test.mjs` and
  `daily-draw-save-e2e.test.mjs`.
- Worker suite: 6 of 7 test files passed. `friends.test.mjs` remains the
  known pre-existing opaque worker failure. The brief's stated worker
  baseline is two known pre-existing failures; this checkout reports one
  failing file in this runner.
- Full client suite was not run. The brief records 3 known sharp-dependent
  client failures as its baseline.

The checkout's `.git` directory is an empty restricted mount, so the
requested `5ef687a` hash cannot be inspected here. The present
`account-worker/src/friends.js` does contain the target-id friend pairing
logic, including cross-slot target matching.

## Deploy steps

No commit or deployment was performed.

1. Deploy the worker first, from `account-worker/`:

   ```sh
   python3 deploy.py apply-migrations
   python3 deploy.py bundle
   python3 deploy.py deploy
   ```

2. Deploy the client from the repository root after the worker is live:

   ```sh
   ./deploy.sh
   ```

3. Smoke check unauthenticated canonical reads before releasing the client:

   ```sh
   curl 'https://woe-account.gartland-79.workers.dev/v1/daily/draw/canonical?date=2026-12-10'
   ```

Before the day's first new Sketch session, the endpoint returns `targetIds:
null`. After it, it returns the immutable five ids.
