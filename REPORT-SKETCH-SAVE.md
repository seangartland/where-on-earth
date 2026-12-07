# Sketch save investigation and fix report

## Part 1 findings before the fix

The worker payload gate is not the failure. The account-worker mock-D1
harness accepts the current client session shape:

| Step | Payload | Result |
| --- | --- | --- |
| Start | Valid local date, integer `seedVersion`, five valid target ids, `rounds: []` | Passes and inserts a session row. |
| One round | The same session plus slot 0, valid points, and integer location, shape, size, and total where the components sum exactly | Passes and updates the row. |
| Completion | The same session with slots 0 through 4 | Passes, marks `completedAt`, and calculates the summed total. |
| Friends read from a second, confirmed account | `GET /v1/daily/draw/friends?date=<local date>` | Passes and returns the completed friend. |

The relevant worker gates all pass for that ladder:

- `validDate` accepts a real current local-date key, including the UTC+14 and
  UTC-12 window covered by the harness.
- `seedVersion` is an integer.
- `validDrawTargets` accepts five unique legacy location ids and the active
  `country:`, `state:`, and `extent:` ids.
- `normalizeDrawRound` accepts slots 0 through 4, at most 800 finite lon/lat
  pairs in range, and component scores from 0 through 1000 whose sum is the
  supplied total.
- Duplicate slots, a changed seed or target list, and malformed input are the
  only relevant rejection paths. The client ladder does not hit them.

The direct worker test run before the fix had 23 passing tests and one known,
unrelated invite landing-page OG-image expectation failure. Its failure is an
old `og-v3.png` expectation against the current `og-v4.jpg` response.

The client token audit identifies the actual loss path. `isSignedIn()` returns
true only when `readAccountSession()` reads a parseable `ACCOUNT_KEY` record
whose `sessionToken` is present and whose numeric `expiresAt` is in the
future. `saveDailyDrawSession()` does not call `isSignedIn()`: it reads only
`readAccountSession()?.sessionToken`. Therefore it skips the POST when the
play surface has no readable account record, including a standalone PWA or
browser surface with separate local storage, a cleared record, or malformed
JSON. In those cases `readAccountSession()` returns `null`. An expired record
returns its stored object, so save attempts the POST with its stale token and
silently swallows the rejection. A token can also expire after `isSignedIn()`
has just returned true, with the same swallowed rejection. For a valid record
`readAccountSession()` returns that object and the save can attempt its POST.

Even with a readable token, a rejected, expired, or unavailable request is
silently swallowed after one immediate retry. The local session is retained,
but opening Sketch later fetched and merged data without posting local rounds
that the server lacked. The hub had no way to distinguish this device-only
state, so it could imply normal shared progress even though friends could not
see it.

## Fix scope

The fix records an unsynced local Sketch session, retries its merged local
state once when Sketch next opens and a token is readable, and clears the mark
only after a successful POST. The Daily hub displays a quiet device-only line
on the Sketch card while that mark remains. No scoring, target healing, seed
selection, or friends SQL behavior changes.

## Verification

- Client Sketch tests: `node --test test/daily-draw.test.mjs test/daily-hub.test.mjs`
  passed, 2 files and 16 tests.
- Worker payload ladder: the mock-D1 `friends.test.mjs` run passes the new
  start, one-round, completion, and second-account friends-read regression.
  The worker suite has 24 passing tests and one pre-existing invite landing
  OG-image expectation failure, as described above.
- Root suite: `node --test test/*.test.mjs` has 70 passing tests and the three
  pre-existing Image Mirror failures caused by the unavailable `sharp`
  package in this clone: transcode, upload, and verify-image.

## Addendum: local persistence, friends, and reset hook

### Local reset audit

- Guilty: `saveLocalSession` formerly read the whole sessions map and replaced
  the entry for its date. Two open surfaces could therefore let a stale empty
  session overwrite a newer session with rounds or completion data.
- Fixed: every local write now merges the stored session with the candidate
  before replacing that date's entry. Rounds are unioned by slot and completed
  state is retained, so a fuller local session cannot be replaced by an
  emptier one.
- Cleared: the server-read merge already unions rounds and preserves local
  completion. Its subsequent local write is now protected by the same
  fuller-session merge, so a stale surface cannot win after a read either.
- Cleared: a local-storage exception still leaves the active in-memory session
  usable. Storage can be unavailable, but its silent catch cannot overwrite a
  valid stored session.

### Friends read

`GET /v1/daily/draw/friends` now starts from every confirmed friendship and
left-joins that friend's completed Sketch session for the requested date. A
completed friend includes total and round totals with `played: true`; a friend
without a completed session returns `played: false`, zero total, and no rounds.
The result UI retains these unplayed friends and offers an invite only when
the returned friends list is actually empty.

### Reset hook

Opening Sketch with `reset-today=1` removes only that local date from
`where-on-earth-daily-draw-v1` before session lookup. Other Sketch dates and
all Pin, streak, and Passport storage are untouched. The parameter is removed
from the current URL after it is consumed, so a normal reload resumes the new
session.

### Addendum verification

- Targeted client tests for session re-sync, device-only status, local
  overwrite protection, reset-today, and friends state pass.
- Targeted worker friends tests pass, including completed, unplayed, and
  zero-friend cases.
