# Brief: Bullseye and Pinpoint follow the displayed (rounded) distance

## Sean's ruling (2026-12-08)

"Any 25km or lower guess should get bullseye and same for 5km and
lower should get pinpoint, perhaps based on rounding display it's
not happening, e.g. if it's 25.4 km it shows to user as 25 which to
them should be bullseye."

The award follows the number the player sees. The reveal displays
Math.round(kmExact) (src/game/round.js:245), so the tiers must
classify on that same rounded value: displayed 25 or less earns
Bullseye, displayed 5 or less earns Pinpoint.

## Verified current state

- src/core/config.js flyoverTier(km) classifies on the exact value
  with strict <: PINPOINT_KM 5, BULLSEYE_KM 25, NEAR_KM 150. Its
  comment says "(exact, unrounded km)". A 25.4 km guess displays
  "25 km" and earns nothing.
- Callers disagree on the input: src/game/round.js:343 passes kmExact;
  src/globe/reveal.js beginTravelReveal / beginBullseyeReveal default
  to flyoverTier(km) where km is the rounded display value.
- The Passport earn tier derives from the same flyoverTier
  (src/meta/passport-store.js:85), so one fix covers the stamp, the
  hint copy, the slow motion, and the Passport badge.
- The worker disagrees with everyone: account-worker/src/daily-score.js
  isBullseye = distance < 25 && score === 1000, isPostcard =
  distance < 150. Worker bullseye counts feed stats, achievements
  (Right on the Map, Sharp Eye) and XP in progression.js and
  daily-aggregates.js. The distance_km stored for daily rounds is the
  client's rounded display value (verify this in the daily guess save
  path before relying on it).

## The change

1. flyoverTier classifies on the rounded value internally:
   const shown = Math.round(km); pinpoint if shown <= 5, bullseye if
   shown <= 25, near if shown <= 150. Every caller keeps passing
   whatever it passes today; the function becomes the single
   definition. Update the stale comment. (BLOWOUT_KM stays as is; it
   is not a player award.)
2. Worker daily-score.js: isBullseye(distance) = distance <= 25 with
   NO score condition (the score === 1000 clause contradicts the
   player's visible award; Sean's rule is distance only), and
   isPostcard(distance) = distance <= 150. The stored distance is
   already the displayed value; if your verification in the save path
   shows it is NOT (exact floats are stored), then round inside the
   helpers instead and say so in the report. Update every call site
   signature accordingly.
3. Do not change the score formula, the displayed distance, or Draw
   mode (Sketch has no distance tiers).

## Tests (ship with the change)

- Boundary tests on both sides: 25.49 displays 25 and earns bullseye;
  25.5 displays 26 and does not; 5.49 earns pinpoint; 5.5 does not;
  150.49 earns near/postcard; 150.5 does not. Client and worker.
- Worker stats test: a stored round at displayed distance 25 counts
  as a bullseye for achievements and XP after the change.
- Suites: root node --test test/*.test.mjs (only the 3 pre-existing
  sharp failures) and the account-worker suite (only the pre-existing
  og-v3 failure).

## Note for the report

Passport earn tiers already stored per location (meta.e) do not
retroactively upgrade; worker stats and achievements recompute from
stored rounds, so they pick the change up on their own. State both
facts plainly.

## Deliverable

Branch bullseye-rounding with code, tests, and
REPORT-BULLSEYE-ROUNDING.md. Commit if git allows. The check-back
handles merging, deploying the site and the worker, and updating the
standing ruling in memory.
