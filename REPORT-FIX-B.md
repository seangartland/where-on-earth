# Daily fix lane B report

## Delivered

- Sketch now stores each date's session locally before attempting account sync. Signed-out players can resume partial sessions, completed sessions remain completed, and the hub reads the local record. Signed-in saves retry once and retain the local record if both attempts fail.
- Resumed Sketch rounds now resolve their target by stored `slot`, including sessions with a missing saved round. The next unfinished slot is played, rather than pairing an index with the wrong target.
- Sketch uses the served target ids from the preceding 29 locally recorded started sessions as an exclusion set when selecting an unstarted day after a pool update. A started day continues to use its stored ids. Pin already uses its deploy-time pinned schedule, so it needs no seeding change.
- Sketch share text now follows Pin's headline and total placement, uses the localized readable date, pipe separator, and `1K` perfect-round convention.
- `/pin`, `/sketch`, and the rewrite's `intent` query now open the intended Daily game after boot, then restore the normal root URL.
- Daily results hide the unused Play again button. Practice still shows it.
- Results keep real target names after the friends summary mounts. A tapped friend chip projects that friend's persisted drawing into the globe overlay against the existing truth outline. Friends totals and round chips use the new completed-friends endpoint contract.

## Verification

- `node test/daily-draw.test.mjs`
- `node test/daily-draw-friends.test.mjs`
- `node test/daily-hub.test.mjs`
- `node --test test/*.test.mjs`: 65 passing test files; the three pre-existing image-mirror failures still report missing `sharp`.

All focused tests passed. The known root-suite failures remain environment-only.
