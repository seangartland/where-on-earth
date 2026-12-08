# Report: Bullseye and Pinpoint follow the displayed (rounded) distance

Branch: bullseye-rounding

## Summary

Resumed a prior attempt that had died mid-task with uncommitted changes.
Verified each change against the brief, found and fixed one gap (the worker
helpers were not actually rounding, despite a comment claiming they matched
the displayed value), reverted an unrelated regeneration diff, ran both
suites, and committed.

## The diff

### src/core/config.js (flyoverTier)

`flyoverTier` now rounds its input before comparing against the tier
thresholds:

```js
export function flyoverTier(km) {
  const shown = Math.round(km);
  if (shown <= PINPOINT_KM) return 'pinpoint';
  if (shown <= BULLSEYE_KM) return 'bullseye';
  if (shown <= NEAR_KM) return 'near';
  if (km > BLOWOUT_KM) return 'blowout';
  return 'normal';
}
```

Boundaries are now inclusive (`<=`) on the rounded value instead of strict
`<` on the exact value, matching Sean's ruling: a 25.4 km guess displays
"25 km" and now earns Bullseye. BLOWOUT_KM is untouched, still compares
against the exact km, since it is not a player award. Every caller
(src/game/round.js passing kmExact, src/globe/reveal.js and
src/meta/passport-store.js defaulting to the rounded display km) keeps
passing whatever it already passed; the single definition now classifies
correctly regardless of which one the caller hands it. The stale "(exact,
unrounded km)" comment is replaced.

### account-worker/src/daily-score.js (isBullseye, isPostcard)

```js
export const isBullseye = (distance) => Math.round(distance) <= 25;
export const isPostcard = (distance) => Math.round(distance) <= 150;
```

`isBullseye` dropped its `score === 1000` clause (distance-only, matching
the player's visible award) and both helpers now round the input internally.
See the save-path verification below for why the rounding is required inside
the helpers rather than assumed at the call site.

### account-worker/src/daily-aggregates.js, account-worker/src/progression.js

Every call site updated to the new one-argument `isBullseye(distance)`
signature (daily-aggregates.js deriveDailyAggregate, progression.js
xpForCompletion and stats).

### Tests

- test/extent-aware-scoring.test.mjs: existing boundary assertions in the
  main sweep test now compare against the rounded ("shown") value instead of
  the exact one; added a new test with explicit both-sides-of-boundary cases
  (25.49/25.5, 5.49/5.5, 150.49/150.5) for flyoverTier.
- account-worker/test/daily-trust.test.mjs: updated the score-curve test's
  assertions and comments to the distance-only, inclusive, round-internally
  behavior; added a boundary test for isBullseye/isPostcard at 25.49/25.5
  and 150.49/150.5; added the brief's required test that a stored round at
  displayed distance 25 counts as a bullseye for XP; updated the canonical
  aggregate fixture (bullseyeCount 1 to 5, since all five of its rounds now
  qualify under the inclusive, distance-only rule).
- account-worker/test/progression.test.mjs: updated the expected XP award
  totals (postcards 20 to 25, bullseyes 6 to 9, total 176 to 184) to match
  the new inclusive boundaries on the same fixture rounds.

### Reverted

assets/draw-targets.json: a regenerated-timestamp diff, unrelated to this
brief. Reverted twice (it regenerates on some local test/build runs); not
part of the committed change.

## Save-path verification (required by the brief)

The brief's claim was: "the distance_km stored for daily rounds is the
client's rounded display value (verify this in the daily guess save path
before relying on it)."

This is **not uniformly true**. There are two separate tables and the stored
value differs between them:

- **Legacy `daily_guesses.distance_km`**: the server's `submitGuess` in
  account-worker/src/friends.js stores `input.distanceKm` directly from the
  client's request body. The client (src/account/friends.js
  `submitDailyGuess`) sends `distanceKm: result.distance`, and `result.distance`
  is `km` in src/game/round.js, which is `Math.round(kmExact)`. So this table
  does hold the rounded display value, as the brief assumed.
- **Canonical `canonical_daily_rounds.distance_km`**: the same `submitGuess`
  function also independently recomputes the guess server-side via
  `scoreGuess(input.guess, answer)` (account-worker/src/daily-score.js),
  which calls `distanceKm(guess, answer)`, the server's own exact haversine
  distance between the raw lat/lng the client sent. It stores that exact,
  unrounded float as `canonical.distance`, with no rounding step anywhere in
  the insert. The migration (account-worker/migrations/0004_daily_trust.sql)
  declares this column `REAL`, consistent with storing a float.

The canonical table is the one that matters here: it is what
`isBullseye`/`isPostcard` actually read, through progression.js (stats, XP,
achievements) and daily-aggregates.js (daily completion bullseye counts).
Had I left the helpers as plain `distance <= 25` / `distance <= 150` (the
prior attempt's state), a guess whose client-displayed distance is "25" but
whose server-recomputed exact distance is, say, 25.3 km would show Bullseye
on screen but silently miss the worker-side bullseye count, achievement, and
XP. That is the exact bug class the brief anticipated with its fallback
instruction ("if your verification...shows it is NOT, round inside the
helpers instead and say so in the report"), so I added `Math.round(...)`
inside both helpers and rewrote the misleading comment and test commentary
that had asserted the stored value was already rounded.

## Suite results

Root suite: `node --test test/*.test.mjs`

```
tests 446
pass 443
fail 3
```

The 3 failures are the pre-existing sharp failures named in the brief:
test/image-mirror-transcode.test.mjs, test/image-mirror-upload.test.mjs,
test/image-mirror-verify-image.test.mjs. No other failures.

Account-worker suite: `npm test` (account-worker/)

```
tests 64
pass 63
fail 1
```

The 1 failure is the pre-existing og-v3 failure named in the brief
(test/friends.test.mjs: "invite landing page carries the inviter name in OG
tags and falls back for invalid tokens" expects `og-v3.png`, the code now
serves `og-v4.jpg`, an unrelated pre-existing asset-version drift). No other
failures.

## Note for the check-back (from the brief)

Passport earn tiers already stored per location (meta.e) do not
retroactively upgrade: a location visited before this change keeps whatever
tier it earned under the old strict/exact classification. Worker stats and
achievements, by contrast, recompute from stored rounds (distance_km read
fresh from canonical_daily_rounds on every stats/achievement read), so they
pick up the new inclusive, rounded classification automatically, with no
backfill needed.

## Commit

All code, tests, and this report are committed on branch bullseye-rounding.
No merge or deploy performed; per the brief, the check-back handles merging,
deploying the site and worker, and updating the standing ruling in memory.
