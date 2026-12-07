# Leaf Cluster removal report

## Removed

- Removed `thanksgiving-2026-leaf-cluster` from `ACHIEVEMENTS` and the Thanksgiving completion award set.
- Removed its badge catalog entry and stale seasonal capture and evidence references.
- Left Thanksgiving 2026 Harvest and Grateful Traveler unchanged.

## Earned rows

No production `user_achievements` rows were deleted.

`progressionProfile` reads earned rows from `user_achievements` but builds
`achievementDefinitions` only from `ACHIEVEMENTS`
(`account-worker/src/progression.js`). The passport achievement grid iterates
definitions and looks up earned IDs (`src/meta/passport.js`), and the friend
profile similarly filters definitions by earned IDs (`src/account/sheet.js`).
Therefore, an old Leaf Cluster row has no rendered achievement card and cannot
grant an identity reward.

One display issue remains by design: the passport and friend-profile counters
use the raw earned-row count while the grids use definitions. An account with a
legacy Leaf Cluster row can show a count one higher than the number of rendered
achievement cards. This report records the issue rather than altering existing
production data or broadening the requested removal.

## Verification

- `cd account-worker && npm test`: 5 test files passed; the sole failing file
  is the accepted pre-existing invite-landing OG failure in
  `test/friends.test.mjs`.
- `node --test test/*.mjs`: 73 passed, 3 failed. Each failure is the accepted
  pre-existing missing `sharp` dependency in the image-mirror tests.
- `git diff --check` passed.

No count assertion referenced the removed achievement. One progression test
assertion that validated a seal using the removed achievement ID was removed.
