# Extent display-name fixes

The extent catalog remains at 283 records. Regeneration retains 376 main Draw targets and 25 small Draw targets.

| id | before | after | Draw pool |
| --- | --- | --- | --- |
| `extent:ngorongoro` | Ngorongoro | Ngorongoro Crater | main |
| `extent:kakadu` | Kakadu | Kakadu National Park | main |
| `extent:bay-of-fundy` | Bay Of Fundy | Bay of Fundy | main |
| `extent:strait-of-hormuz` | Strait Of Hormuz | Strait of Hormuz | main |
| `extent:strait-of-magellan` | Strait Of Magellan | Strait of Magellan | main |

The IDs, geometry, eligibility, and all other target fields are unchanged. No renamed extent is a small-pool target; the small pool count remains 25.

## Verification

- Regenerated with `node build/make-draw-targets.mjs`, which writes both Draw pools.
- `node --test "test/*.mjs"`: 328 passed and 3 failed. The failures are the documented pre-existing image-mirror tests (`transcode`, `upload`, and `verify-image`), each because `sharp` is unavailable in this checkout.
- The extent-aware scoring test passed in this checkout; the anticipated pre-existing drake failure did not recur.
- `node --check build/make-draw-targets.mjs` and the pool-count validation passed.

## Merge note (check-back, 2026-12-06)

Union-merged into prod main after extent wave 4 and the small-pool trim had landed. The merged bank is 293 extents; regeneration on that bank retains 386 main Draw targets and 17 small Draw targets, identical to prod main before the merge. Only the five display names above differ; the lane's stale small pool of 25 was not taken.
