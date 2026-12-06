# Report: the largeness rule for the Draw pool

## The constant

`OVERSIZED_AREA_CAP = 17100000` in `build/make-draw-targets.mjs`, declared alongside the other rule constants (`PREVIOUS_MIN_AREA`, `MAX_CAP`, `MIN_MAIN_PART_SHARE`), with a comment citing the Russia standard (Sean, 2026-12-05).

In `process()`, a target's drawable area (the main-component area after the 85% main-part rule, same measure used for every other eligibility check) is compared against the cap right after the existing floor check and before the env-driven `MAX_AREA` check and the bounding-cap check:

```js
if (area > OVERSIZED_AREA_CAP) return { ...record, eligible: false, exclusion: `drawable area exceeds the oversized-target cap of ${OVERSIZED_AREA_CAP.toLocaleString('en-US')} km2 (the Russia standard)`, areaKm2: area, reduction };
```

The pre-existing editorial exclusion (`record.name === 'Russia' || record.name === 'Antarctica'`) is unchanged and still runs first, so Russia and Antarctica remain excluded by name as before. The new cap is the general rule and the governing mechanism going forward; no other eligibility rule (floor, main-part share, bounding cap) was touched.

## Eligibility changes

Regenerated via `node build/make-draw-targets.mjs` (the existing builder path, no env overrides).

| id | area | before | after |
|---|---|---|---|
| `extent:soviet-union` | 22,189,442.90 km2 | eligible | ineligible: "drawable area exceeds the oversized-target cap of 17,100,000 km2 (the Russia standard)" |
| `extent:mongol-empire` | 27,893,002.56 km2 | eligible | ineligible: same exclusion text |

Verified by diffing `assets/draw-targets.json` targets before and after: exactly these two ids leave the eligible set, nothing is added, and every surviving target is byte-for-byte identical (ids, areas, centroids, bounding caps, silhouettes). No other target crossed the cap.

`assets/draw-targets-small.json`'s 19-member target list (extents under 5,000 km2) is unchanged, since both empires were already far outside that pool's upper band; only the descriptive `exclusion` text on their `rejected` entries changed to name the cap instead of the old generic area message.

## New eligible pool count

322 main targets (162 countries, 112 extents, 48 states) in `assets/draw-targets.json`, down from 324 (114 extents before). `REPORT-POOL2.md` was regenerated with the new total.

## Suite counts

- `node --test "test/*.mjs"`: 327 tests, 324 pass, 3 fail. The 3 failures (`test/image-mirror-transcode.test.mjs`, `test/image-mirror-upload.test.mjs`, `test/image-mirror-verify-image.test.mjs`) are pre-existing and unrelated: they fail with `Cannot find package 'sharp'` in this environment, and fail identically with this change stashed out, before any of this work.
- Added `test/draw-oversized-cap.test.mjs` (4 tests, all pass): the cap constant's value, a synthetic over-cap target (40-degree box, ~19.4M km2) excluded by the cap, a synthetic under-cap target (36-degree box, ~15.8M km2) not excluded by it, and both named empires confirmed ineligible in the regenerated pool.
- `node --check build/make-draw-targets.mjs` and `node --check test/draw-oversized-cap.test.mjs`: pass.
- Conflict-marker scan: none found.

## Merge addendum (check run, 2026-12-05)

Current prod main (c1e5202, extent waves 1b and 3 plus the Taiwan and Sri Lanka extent removals) was merged into this branch before the prod merge. The three conflicts (assets/draw-targets.json, assets/draw-targets-small.json, REPORT-POOL2.md) were resolved by taking main's pool files as the baseline and regenerating with `node build/make-draw-targets.mjs` from the merged extents data. Final pool: 376 main targets (162 countries, 166 extents, 48 states), down from main's 378, with exactly soviet-union and mongol-empire losing eligibility and no other target crossing the cap. The small pool is 25 targets after the merge. Both empires remain present in assets/extents.json.
