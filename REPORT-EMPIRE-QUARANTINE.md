# Empire extent quarantine report

## Change

All 34 extents whose `source` names Cliopatria were moved from
`assets/extents.json` to `assets/extents-quarantine.json`. The five existing
judgment-call records remain in quarantine. `build/quarantine-cliopatria.mjs`
derives the set from the source field and fails if it differs from the approved
34-id census.

## Counts

| Artifact | Before | After |
| --- | ---: | ---: |
| Extents in `extents.json` | 347 | 313 |
| Main Draw pool | 429 | 397 |
| Small Draw pool | 27 | 27 |
| Quarantine records | 5 | 39 |

The main pool loses 32 targets because two of the quarantined extents were
already ineligible. The small pool is unchanged.

## Verification

- PASS: source-derived census is exactly the approved 34 ids.
- PASS: `extents.json` has no source containing `Cliopatria`.
- PASS: both Draw pools contain none of the 34 quarantined extent ids.
- PASS: the quarantine file contains all 39 records.
- PASS: every remaining extent record is byte-identical to `github/main`
  commit `85fac64`.
- PASS: the stored Sketch-session target-healing test passes.
- PASS: `node --test "test/*.mjs"` reports 77 passing tests and only the
  three pre-existing image-mirror failures. Each fails because `sharp` is not
  installed in this sandbox.

## Delivery state

No merge or deployment was performed. Git metadata is read-only in this
sandbox, so the completed change could not be committed or pushed.
