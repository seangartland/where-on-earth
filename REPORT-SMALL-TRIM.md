# Small Extents pool trim report

## Change

`build/make-draw-targets.mjs` now has an explicit `SMALL_POOL_EXCLUDED_IDS` list for the Small Draw pool only. It excludes these eight extent IDs during generation:

- `extent:sognefjord`
- `extent:tonle-sap`
- `extent:qinghai-lake`
- `extent:lake-van`
- `extent:lencois-maranhenses`
- `extent:oresund`
- `extent:jeju`
- `extent:lake-chad`

The source extents remain in `assets/extents.json`. The exclusions are represented as editorial small-pool exclusions in the generated rejected records, so future regenerations retain the ruling.

## Pool counts

- Small pool before: 25 targets.
- Small pool after: 17 targets.
- Main pool after regeneration: 378 targets.
- Current `origin/main` main pool: 378 targets.

The main count is unchanged. The brief's expected count of 376 is stale against current `origin/main` at `c1e5202`.

Socotra, Shetland, and Reunion remain in the Small Draw pool.

## Verification

- `node build/make-draw-targets.mjs`: passed, reporting 378 main targets and 17 small extent targets.
- `node --check build/make-draw-targets.mjs`: passed.
- `node --test "test/*.mjs"`: change-specific Small Draw pool coverage passed. The full suite exited nonzero only for the three pre-existing image-mirror environment failures caused by missing `sharp`, plus the pre-existing extent-aware-scoring failure tied to the separate Drake Passage bank question.

No deployment was performed.
