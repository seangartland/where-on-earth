# Daily fix lane A report

Implemented the worker and thin client changes for the shared Sketch and Pin Daily rules.

## Changes

- Sketch completion now calls Pin's shared streak writer with the session's captured date. A partial Sketch session does not call it, and a Pin plus Sketch completion on the same date remains one streak increment.
- The account worker awards Sketch XP exactly once when five stored rounds complete. It uses Pin's existing base 100 plus `min(50, floor(total / 100))` score bonus calculation. Sketch has no distance-based postcard or bullseye XP components, so a 5,000 Sketch earns 150 XP, matching Pin's base and score scale.
- Sketch results display the awarded XP once the completion write returns.
- The Sketch postcard hook runs only after completion. It checks that an extent has a shipped postcard, uses the existing distance earning bar, and shares one local five-card daily reservation with Pin. The reservation is keyed by the Daily date, so playing both modes cannot reserve more than five cards.
- `GET /v1/daily/draw/friend-round` now returns 404 unless the caller has stored that same round for the requested date, in addition to its existing friendship gate.

## Sketch score trust boundary

The worker validates the stored Sketch record shape, bounds, component sum, slots, and completion transition. It cannot recompute drawing geometry from the simplified point list and target geometry available to the account worker, so the component totals, including the XP score bonus, remain client-trusted. Pin remains server-scored from its canonical answer data.

## Verification

- `node --test test/daily-streak.test.mjs test/daily-draw.test.mjs test/passport-store-distance.test.mjs`
- `node --test account-worker/test/friends.test.mjs`

The worker suite still has the documented unrelated invite OG assertion failure in its full run. The root suite still has the three documented `sharp` environment failures. No deploy was performed.
