# Draw v2 multipart quarantine report

## Change

Added the approved 2026-12-10 multipart quarantine ids to
`MULTIPART_QUARANTINE_IDS` in `build/make-draw-targets.mjs`:

- `country:United States`
- `country:Canada`
- `country:Japan`
- `country:Italy`
- `country:Greece`
- `country:Turkey`
- `country:Scotland`
- `country:Papua New Guinea`
- `country:Azerbaijan`
- `country:Equatorial Guinea`
- `country:Timor-Leste`
- `country:Palestine`

The builder comment records why each target misrepresents its place. Its
existing-targets guard now permits only the named quarantine removals and
still requires every other checked target to be byte-identical.

The normal guard also identifies 27 pre-existing, unrelated source-to-pool
differences. As in the prior quarantine regeneration, the pool was therefore
rebuilt with the builder's existing `DRAW_TARGETS_SKIP_EXISTING_CHECK=1`
regeneration path. The guard itself was not broadened beyond the approved
12 removals.

## Pool counts

| Pool | Before | After |
| --- | ---: | ---: |
| Main Draw pool | 443 | 431 |
| Small Draw pool | 28 | 28 |

The regenerated main pool contains 152 countries, 219 extents, and 60
states.

## Verification

- PASS: all 12 approved ids are absent from the main pool.
- PASS: today's five targets remain in the main pool:
  `extent:the-outback`, `extent:grand-teton-national-park`,
  `country:Saudi Arabia`, `extent:banda-sea`, and `country:Madagascar`.
- PASS: the small pool remains at 28 targets.
- PASS: `node --check build/make-draw-targets.mjs`.
- PASS: conflict-marker scan of changed pool and test files found none.
- `node --test test/*.test.mjs`: 85 passing files and 3 known sharp
  failures. The failures are `image-mirror-transcode`, `image-mirror-upload`,
  and `image-mirror-verify-image`; each cannot load the missing `sharp`
  package in this sandbox.

## Test expectation updates

- `test/draw-rotation.test.mjs`: replaced the quarantined Italy rotation
  fixture with Portugal and its measured score expectations.
- `test/draw-scoring.test.mjs`: replaced the quarantined United States
  location fixture with Madagascar.

No deployment or commit was performed.
