# Report: Sketch repeats and divergent daily picks

Branch `sketch-repeat-fix`. Brief: BRIEF-SKETCH-REPEAT.md.

## What changed

### A. Shared served history

- **Worker** (`account-worker/src/friends.js`, route added in `account-worker/src/index.js`):
  `GET /v1/daily/draw/recent-served?date=YYYY-MM-DD`, authenticated like the other
  daily draw routes (401 `UNAUTHORIZED` without a session). `date` is required and
  goes through the same `validDate` check as the other daily endpoints (400
  `INVALID_DAILY_DATE` if missing or out of range); there is no today-UTC default.
  It returns `{ date, targetIds }`: the sorted union of `target_ids` across **all
  accounts'** `daily_draw_sessions` rows with `local_date` from `date - 29 days` up to
  but not including `date`. Started-but-unfinished rows count, because a started
  session means those targets were served.
- **Client** (`src/modes/daily-draw.js`):
  - `fetchSharedServedIds(date)` calls the endpoint with the client's local date,
    using a 3 s timeout and a per-date cache for the page session. Only successful
    responses are cached. A signed-out client gets `[]`.
  - `sketchServedIds(date, fetchShared)` returns the union of the local
    `recentServedIds(date)` and the shared set. Any fetch failure or timeout falls
    back to local-only, which is the old behavior, so play is never blocked.
  - `openDailySketch` passes that merged set to **both** `dailyDrawIds` (fresh deal)
    and `healSessionTargetIds` (heal of an unfinished session). The fetch only runs
    when it is needed: on a fresh deal, or when an unfinished session actually
    contains a target that left the pool. A stored session that is still valid
    opens with no extra request.
- **Deploy:** the worker source in this repo is the change. I did not deploy, as the
  brief directs. The worker has to be live before or together with the client
  (see the guard notes below).

### B. Friend-round target guard

- **Worker:**
  - `GET /v1/daily/draw/friend-round` now returns `targetId`, the friend's own
    `target_ids[slot]`.
  - `GET /v1/daily/draw/friends` now returns `targetId` on each summary round
    (`{ slot, targetId, total }`).
- **Client** (`src/modes/daily-draw-friends.js`, `src/modes/draw-mode.js`):
  - `mountRoundFriends`, the single `mountDrawFriendChips` call shared by the live
    reveal and the results viewer, now passes `targetId: entry.target.id`.
  - `drawFriendRows(friends, slot, targetId)` drops a friend whose summary round at
    that slot names a different target. That friend gets no chip, which means "no
    comparable round for this slot". A summary round with no `targetId` (from an
    older worker) stays listed, and the check happens on tap.
  - On tap, the fetched round is swapped in only if `response.targetId === targetId`
    (`friendRoundMatchesTarget`). This is strict: a missing `targetId` also counts as
    a mismatch. On a mismatch the player's own drawing and scores stay, the
    selection resets, and that friend's chip leaves the strip.
  - **Consequence:** if this client ships before the worker, every friend tap falls
    back to the player's own drawing until the worker deploys. That is the honest
    failure mode (no wrong pairing), but deploy the worker first.
- The totals summary chips (`mountDrawFriendSummary`) are unchanged. They show
  per-slot totals and draw no shapes, so a wrong drawing/truth pairing cannot
  happen there.

## Determinism argument: why every client now deals the same day

A day's picks are `picksForDay(queue(pool), day, replayedHistory ∪ servedIds)`. The
queue and the replay depend only on the pool and the date, so every client running
the same build computes the same queue and the same replayed history. Only
`servedIds` could differ between clients.

- **Before:** `servedIds` came only from each device's local sessions. Sean's device
  had Orinoco from 2026-12-07 and Thadd's did not. After the quarantine changed the
  pool, the replay no longer contained Orinoco either. The two exclusion sets
  differed, so the picks diverged.
- **After:** `servedIds = local ∪ shared`, where `shared` is every target any account
  was served in the window. A signed-in device's local sessions are saved to the
  worker, so normally `local ⊆ shared`, and every client's set equals the same
  `shared` set for that date. The same queue, history, and exclusion set give
  identical picks.
- **Pool changes:** the shared set records what was actually served, not a replay,
  so changing the pool can no longer erase a served target from the exclusions.

**Remaining cases where picks can still differ (bounded, stated plainly):**

- **Offline or signed-out play, or a failed fetch.** The client falls back to
  local-only, which is the old behavior.
- **A local session that never synced.** Its ids are only on that device, so that
  device's set is a superset of everyone else's.
- **Writes after the deal.** The shared set for a date only grows as players open
  earlier days. A late write that adds a *new* id inside the window after someone
  has already dealt could split later dealers from earlier ones. Such a write only
  happens if an earlier day was itself dealt divergently, which is what this fix
  removes going forward.
- **Already stored days are not rewritten.** Stored target ids always win, so
  2026-12-08's divergent sessions stay as played. The guard in B makes their friend
  comparisons honest.

## Tests

New file `test/sketch-repeat.test.mjs`:

- **Two-client determinism (the incident).** Yesterday (2026-11-07) is dealt from the
  pre-quarantine pool. Client A has that session locally and client B has none. A
  34-target quarantine then shrinks the pool. The test first asserts the unfixed,
  local-only path fails: B repeats a served target (`state:US-34`) and A and B
  diverge. With the shared set, A and B compute identical picks and neither contains
  any served target.
- **Pool change.** Three days are dealt from the old pool, then the pool loses 34
  entries. The test asserts that the replay alone repeats a served target, then that
  the next day's picks with the shared set exclude every actually-served target.
- **Fallback and fetch.** A failed shared fetch yields the local set. The fetch uses
  `?date=<client local date>` and is cached once per date.
- **Friend-round guard.**
  - `drawFriendRows` drops a summary round whose target differs.
  - `friendRoundMatchesTarget` rejects a different or missing target.
  - A mounted chip strip (minimal fake DOM) whose friend fetch returns a different
    target renders only the player's drawing, resets the selection, and removes the
    chip.
  - A matching target swaps the friend's drawing in.

Worker tests (`account-worker/test/friends.test.mjs`):

- **recent-served.**
  - Day -29 is included and day -30 is excluded. The requested date itself is
    excluded.
  - The result is the union across three accounts, including one who never played
    the in-window days.
  - Passing `date` one day earlier moves the window: day -30 comes in and day -1
    goes out.
  - A missing `date` returns 400.
  - The route is added to the auth-required list.
- **friend-round** returns the friend's `targetId`, both in the existing
  friendship test and in a new Sean/Thadd-shaped divergent-day test.
- The existing friends-list test now expects `targetId` on each round.

Suite results (run in the foreground):

- **Root `node --test test/*.test.mjs`:** only the 3 pre-existing sharp failures
  (`image-mirror-transcode`, `image-mirror-upload`, `image-mirror-verify-image`).
  Everything else passes.
- **`account-worker` `node --test test/*.test.mjs`:** only the pre-existing og
  failure ("invite landing page carries the inviter name in OG tags…"). Everything
  else passes.

## Pin Daily (out of scope, not changed)

`src/daily.js` `dailyIds` has the same structural weakness: it replays from day 0
with the current pool, so a pool change can make it forget a target that was actually
served and repeat it within 29 days. It does **not** have the divergence half of the
bug:

- It uses no per-device exclusion, so every client running the same build gets
  identical picks.
- The worker validates guesses against its own canonical `manifestIds` list.
- Pinned dates (`assets/daily-pins.json`) are fixed regardless of the pool.

The remaining risk is repeat-after-pool-change only, not split days.

## Notes

- The recent-served query scans `daily_draw_sessions` by `local_date` across all
  accounts. That is fine at the current row counts. If the table grows large, an
  index on `local_date` would help. I added no migration (scope).
