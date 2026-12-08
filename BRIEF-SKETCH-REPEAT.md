# Brief for Opus: Sketch repeats and divergent daily picks

## What happened (verified from production D1 and the client code)

- 2026-12-07: Sean's Sketch day included extent:orinoco-delta.
- 2026-12-08: Thadd's Sketch round 1 was extent:orinoco-delta again.
  Sean's 2026-12-08 picks were different from Thadd's (Sean: UAE,
  Lithuania, Lake Erie, Black Sea, Kola Peninsula; Thadd: Orinoco,
  UAE, Lithuania, Lake Erie, Black Sea). Same day, different rounds,
  breaking the same-targets-for-everyone design.
- Knock-on effect in the new results viewer: friend rounds are served
  by SLOT, so Sean opening his round 1 (UAE) and tapping Thadd's chip
  sees Thadd's round 1 drawing, which was an Orinoco drawing in South
  America, rendered against the UAE truth. Wrong pairing.

## Root cause (two layers, both verified in src/modes/daily-draw.js)

1. dailyDrawTargets replays every past day from day 0 using TODAY's
   pool to build the trailing 29-day exclusion set. The 2026-12-07
   empire quarantine changed the pool (34 targets removed), so the
   replayed 2026-12-07 picks no longer match what was actually
   served, and Orinoco fell out of the replayed history.
2. The backstop, recentServedIds(date), reads only the player's own
   LOCAL sessions (localSessions()). Thadd skipped 2026-12-07, so his
   client had no record of Orinoco being served. Sean's client did
   exclude it (he played it), which shifted his whole day by one
   slot, producing the divergence.

## The fix

A. Shared served history from the worker:
   - New authenticated endpoint on the account worker (follow the
     existing daily endpoints' auth and response conventions):
     GET /v1/daily/draw/recent-served returns the union of target_ids
     from daily_draw_sessions whose local_date falls in the trailing
     29 days before a given date (accept ?date=YYYY-MM-DD; default
     today UTC is NOT acceptable, the client passes its local date).
     Response shape: { date, targetIds: [...] }.
   - Client: when opening a Sketch day (openDailySketch path), fetch
     recent-served for that date and merge it with recentServedIds
     (local) into the servedIds passed to BOTH dailyDrawIds and
     healSessionTargetIds. Cache the fetched set per date for the
     session. If the fetch fails or times out, fall back to the
     local-only set (today's behavior) rather than blocking play.
   - Sync the worker source the way the repo requires (the worker in
     this repo is the source of truth; note the deploy happens from
     the account-worker directory used by deploy.py, and the
     check-back will handle deployment; your job is correct code and
     tests in the repo).

B. Friend-round target guard:
   - The friend-round response must carry the target id of the
     friend's round at that slot (from the friend's session
     target_ids). Extend the worker response and the client types.
   - In the chips flow (mountDrawFriendChips callers in draw-mode.js,
     both live reveal and the results viewer), only swap in a friend's
     drawing when its target id matches the round being viewed; on a
     mismatch, keep the player's own drawing and do not show the
     friend chip as comparable (simplest honest behavior: treat that
     friend as not having a comparable round for this slot). State
     what you implemented in the report.

## Tests (ship with the change)

- Two-client determinism test reproducing the incident: client A has
  a local session yesterday containing target X; client B has none.
  With the shared served set including X, both clients compute
  IDENTICAL picks for today and X appears for neither. The test must
  fail on the unfixed code for client B.
- Pool-change test: picks computed for a day, then the pool loses
  entries (simulating the quarantine), then the next day's picks with
  the shared served set still exclude the actually-served targets.
- Worker test for recent-served: window boundaries (29 days in, 30
  days out), union across accounts, date parameter honored.
- Friend-round guard test: a friend round whose target differs is
  not swapped in.
- Suites: root node --test test/*.test.mjs (only the 3 pre-existing
  sharp failures acceptable) and the account-worker suite (one
  pre-existing og-v3 failure acceptable).

## Out of scope

- Pin Daily seeding (daily.js) has its own internal mechanism; note
  in the report whether it shares the pool-change weakness, but do
  not change it.
- No changes to scoring, the viewer UI beyond the guard, or the
  gallery.

## Deliverable

Branch sketch-repeat-fix with code, tests, and
REPORT-SKETCH-REPEAT.md (include the determinism argument: why every
client now deals the same day). Commit if git allows.
