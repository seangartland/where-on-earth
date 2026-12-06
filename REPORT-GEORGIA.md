# Georgia Draw display-name report

## Regenerated records

| id | source | old name | new name |
| --- | --- | --- | --- |
| `country:Georgia` | country | Georgia | Republic of Georgia |
| `state:georgia` | state | Georgia | Georgia, USA |

The Draw pool remains 306 targets before and after regeneration. Those are the only two changed target records; every other target record is byte-identical, and neither changed record differs outside its `name` field.

## Duplicate display-name scan

The regenerated main pool has zero exact duplicate display names. `assets/draw-targets-small.json` is byte-identical because it contains extents only and no affected record.

## Guessing paths

Georgia appears in Guess data only as country context for city locations, including Tbilisi; it is never a bare Georgia target or clue. US states are not Guess targets. No other bare ambiguous Georgia player surface was found.

## Verification

- `node --test test/draw-mode.test.mjs`: 11 passed, 0 failed.
- `node --test "test/*.mjs"`: 318 passed, 3 failed of 321. The three failures are the existing image-mirror test files, which cannot import the unavailable `sharp` package.
- `node --check build/make-draw-targets.mjs`: passed.
- Conflict-marker scan and `git diff --check`: passed.
