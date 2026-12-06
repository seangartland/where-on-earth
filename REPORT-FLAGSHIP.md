# Report: the Daily flagship metric

What shipped, against BRIEF.md and DESIGN-DAILY.md section 2.

## 1. The computation

`account-worker/src/flagship.js` is the worker-side computation.

- `computeFlagshipMetric(env, now)` counts completed Pin sessions from
  `canonical_daily_completions` and completed Sketch sessions from
  `daily_draw_sessions` (`completed_at IS NOT NULL`) over the trailing 14
  full calendar days before the evaluation date, plus how many days Sketch
  has had any recorded session at all (`sketchHistoryDays`, the 14-day
  data clock called for in section 2).
- `decideFlagship(metric, currentFlagship)` is the pure decision: Pin until
  14 days of Sketch history exist; otherwise the trailing game only takes
  the slot if it leads the incumbent by at least 10 percent (hysteresis
  holds the current order inside that band, in both directions). No DB
  access, so it is directly unit-tested for every rule in isolation.
- `evaluateFlagshipWeekly(env, now)` is the weekly job. It only evaluates
  and writes when `now` falls on a Monday (UTC); any other day it is a
  no-op that returns the stored config unchanged. That guard lives in the
  computation itself, not in whatever calls it, so the hysteresis
  guarantee (the order cannot flip more than once a week) holds no matter
  how often a trigger happens to call this.
- `readFlagshipConfig(env)` is what the hub reads. A missing row (before
  the first Monday evaluation ever runs) returns Pin, the same fallback
  the client uses on a failed read.

Storage: migration `0012_flagship_config.sql` adds a single-row table,
`flagship_config`, keyed by a fixed id (`'current'`). There is one global
order, never a per-player one, matching the "global, not personalized"
ruling in section 2.

## 2. The read and write shape

Two unauthenticated routes in `account-worker/src/index.js`, next to the
existing `/health` and `/v1/sync` routes rather than inside
`handleFriends`:

- `GET /v1/daily/flagship`: returns `readFlagshipConfig`. This is what the
  hub calls every render.
- `POST /v1/daily/flagship/evaluate`: runs `evaluateFlagshipWeekly`. This
  is the one a scheduler trigger calls (see section 4).

Why a dedicated endpoint instead of folding the flagship into an existing
read (`/v1/me`, `/v1/sync`): both of those are per-account and require a
session; the flagship order is global data with no owner, so it needs no
session and should not force the hub to be signed in just to read a card
order. A dedicated unauthenticated route matches the shape `/health`
already uses for other non-personal reads.

Why unauthenticated even for the `evaluate` POST: the job takes no input
from the caller, derives its result purely from existing session data,
and is self-limiting to one write per Monday regardless of how many times
it is called. There is nothing an uninvited caller can do with it beyond
triggering a no-op recompute on the wrong day, or the same correct
recompute on Monday a cron would have triggered anyway. Adding a shared
secret would need a new deploy var with no corresponding risk removed.

## 3. The hub

`src/modes/daily-hub.js` adds `fetchFlagship()`, called once per hub
render alongside the existing Sketch session fetch. It calls
`GET /v1/daily/flagship` through the existing `accountApi` helper (no
token; this is a public read) and returns `'sketch'` only when the
response says so explicitly; every other outcome (thrown error, timeout,
non-200, missing field, or any value that is not exactly `'sketch'`)
returns `DAILY_HUB_FLAGSHIP` (`'pin'`). `dailyHubModel` already accepted a
`flagship` parameter (added when the hub itself landed); `render()` now
passes the fetched value instead of relying on the hardcoded default.

Card order, the flagship badge, and which game gets `Play`/`Resume` vs.
the trailing card were already wired through `dailyHubModel`; this change
only supplies it the live value instead of the constant.

## 4. Triggering the Monday evaluation in production

The account worker has no scheduler surface today: `wrangler.jsonc` has
no `triggers.crons` block, and `src/index.js` exports no `scheduled`
handler. Stating this plainly, as the brief asked: nothing currently
calls `POST /v1/daily/flagship/evaluate` in production, so the flagship
order will not move on its own after this lands.

What it needs to go live, in order of preference:

1. Add a `triggers.crons` entry to `wrangler.jsonc` (for example
   `"0 10 * * 1"`, Monday 10:00 UTC, clear of the Daily midnight reset)
   and a `scheduled(event, env)` export in `src/index.js` that calls
   `evaluateFlagshipWeekly(env)` directly. This is the natural fit: no new
   network hop, no new secret, and it reuses the same guard the HTTP route
   uses. It needs a `wrangler deploy` that includes the cron, which is a
   deploy-config change outside this lane's scope (BRIEF.md says not to
   deploy here).
2. Until that lands, an external scheduler (a GitHub Actions workflow on a
   `cron:` schedule, or any cron-as-a-service pinger) hitting
   `POST https://api.where-on.earth/v1/daily/flagship/evaluate` once a day
   is sufficient and safe: the Monday guard inside the function makes
   extra calls on other days harmless no-ops, so a daily ping (rather than
   a precisely-timed weekly one) is actually the simpler and more
   resilient choice. The report and computation are shipped either way,
   so whoever owns the deploy config can pick between these without
   touching this code.

Until a trigger exists, `flagship_config` stays empty and
`readFlagshipConfig` keeps returning Pin, which is the correct default
per section 2 ("until 14 days of data exist, the guessing Daily is the
flagship").

## 5. Tests

- `account-worker/test/flagship.test.mjs`: the 14-day history gate holds
  even when Sketch heavily leads; the order flips only at a 10 percent
  lead and holds at 9 percent, in both directions (Pin to Sketch and back);
  a zero-session incumbent flips to any positive challenger while
  zero-zero holds; a missing config row falls back to Pin;
  `computeFlagshipMetric` counts only completed sessions inside the
  window; the weekly job is a no-op on a Tuesday and writes only on a
  Monday.
- `account-worker/test/migrations.test.mjs`: migration `0012` is
  idempotent and the `flagship` column rejects a value that is not `pin`
  or `sketch`.
- `test/daily-flagship.test.mjs`: the client's route string and the
  worker's route string agree; `fetchFlagship` defaults to Pin on a
  thrown fetch error, on a missing field, and on a malformed value, and
  returns Sketch only on an explicit `{ flagship: 'sketch' }` response.

Existing suites were run unchanged after these edits: the account worker
suite (`node --test test/*.test.mjs` in `account-worker/`) and the root
client suite (`node --test test/*.test.mjs`). Both show the same failures
before and after this work: one pre-existing worker test
(`invite landing page carries the inviter name in OG tags...`, failing on
an OG image asset path that predates this branch) and three pre-existing
`image-mirror-*` tests unrelated to the Daily hub. Nothing newly broke.
