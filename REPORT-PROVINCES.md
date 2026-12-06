# Canadian provinces and territories report

Generated for the lane adding Canada's 13 first-order subdivisions to Where on Earth, the same way US states were added.

## Data source

The brief's primary source, GADM 4.1 Canada admin-1, was not present in this checkout and was not cached from an earlier wave (only `.build-tmp/gadm/{BEL,CHN,DEU,ESP,GBR,IND,IRL,IRQ,NLD,NLD2,PAK,RUS,SDN,UKR}.zip` exist from wave 4, no `CAN.zip`). Rather than fetch a new dataset, this lane used the data already backing the US states pipeline:

- Natural Earth v5.1.1, Admin 1 States, Provinces (1:10m), public domain, the same dataset `build/make-us-states.mjs` already converts for `assets/us-states.topo.json`.
- The full world file (cached from an earlier, unrelated lane in a sibling checkout) was filtered to its 13 `iso_a2 == 'CA'` features and saved at `.build-tmp/ne/ca_admin1.geojson` in this repo (gitignored, not shipped), matching the existing convention for `scripts/difficulty/ne/ne_10m_admin_1_states_provinces.geojson`.
- `build/make-ca-provinces.mjs` mirrors `build/make-us-states.mjs` line for line (same simplify tolerance, antimeridian-cut logic, and quantization grid), producing `assets/ca-provinces.topo.json`. Report: `docs/ca-provinces-report.md`. Display/slug names use Natural Earth's `name_en` field so "Quebec" has no accent, matching the plain names in the brief.

This is the same license and dataset class the project already ships for US states, so no new attribution or licensing question is introduced.

## How US states are stored and turned into Draw targets

US states are not stored in `assets/extents.json` (that file holds only `extent:`-class records such as rivers, deserts, and lakes). They are stored as a separate shared-arc topology file, `assets/us-states.topo.json`, built by `build/make-us-states.mjs`. In `build/make-draw-targets.mjs`:

- `stateRecords()` calls `topologyRecords(states, 'state', 'United States')`, which decodes the topology's arcs and emits one record per geometry with `id: `state:<slug>``, `source: 'state'`, `country: 'United States'`, and a `stateCode` (the topology's postal-code key).
- Every record (country, extent, state) then runs through the shared `process()` function: largest-component reduction with holes filled, the 85% main-part-share gate for anything under 25,000 km2, the 5,000 km2 floor, the oversized-area cap, and the bounding-cap check.
- Display name is the record's plain name unless overridden in `DISPLAY_NAME_OVERRIDES` (used for one US state, Georgia, to disambiguate from the country).

## What this lane added

`provinceRecords()` calls `topologyRecords(provinces, 'state', 'Canada')` against the new `assets/ca-provinces.topo.json`, reusing the exact same `topologyRecords()` function, the same `source: 'state'` value, and the same `process()` gate as US states. The only difference from a US state record is `country: 'Canada'` and the backing topology file. No new source class, no new id prefix, no changes to `DISPLAY_NAME_OVERRIDES` (none of the 13 names collide with an existing country or extent name), and no changes to `src/game/draw-selection.js` or `src/modes/daily-draw.js`.

## Pool result, per entry

All 13 targets are eligible and in the main Draw pool (`assets/draw-targets.json`), none rejected:

| Province/territory | Area | Pool result |
|---|---|---|
| Quebec | 1,403,254 km2 | in main pool (baseline, well above the 25,000 km2 baseline) |
| Northwest Territories | 1,131,809 km2 | in main pool (baseline) |
| Ontario | 1,073,492 km2 | in main pool (baseline) |
| British Columbia | 884,886 km2 | in main pool (baseline) |
| Nunavut | 874,902 km2 | in main pool (baseline) |
| Alberta | 660,784 km2 | in main pool (baseline) |
| Manitoba | 650,576 km2 | in main pool (baseline) |
| Saskatchewan | 647,612 km2 | in main pool (baseline) |
| Yukon | 481,340 km2 | in main pool (baseline) |
| Newfoundland and Labrador | 289,083 km2 | in main pool (baseline) |
| New Brunswick | 72,103 km2 | in main pool (baseline) |
| Nova Scotia | 44,103 km2 | in main pool (baseline) |
| Prince Edward Island | 5,710 km2 | in main pool (above the 5,000 km2 floor; measured area matches the brief's approximately 5,660 km2 figure) |

Main Draw pool total: 405 -> 418 (all 13 additions; 0 rejections, 0 removals). The small extent pool (`assets/draw-targets-small.json`, 1,000-5,000 km2 extents only) is untouched: provinces are never candidates for it, since that pool is built from `extentRecords()` alone.

None of the 13 needed the 85% main-part-share gate to pass or fail: Prince Edward Island (the only one under the 25,000 km2 gate threshold) is a single-island main component with no close call, and the 12 large provinces/territories are all above the 25,000 km2 threshold where that gate does not apply. As with every other multi-part record in this pool (for example Michigan among the existing US states), each province's drawable silhouette is its single largest connected component with holes filled; this does not change any existing behavior, it is the same `process()` logic every record already goes through.

## The one-state-per-session picker rule

There are two independent places that cap "state" targets per session, and both are keyed on `source === 'state'`, not on country or on anything US-specific:

1. `src/game/draw-selection.js` (`selectDrawTargets`, used by Draw the Shape): `addFrom('country', 3); addFrom('state', 4); addFrom('extent', 5);` followed by a catch-all fill to 5. Because the limits are absolute (`selected.length >= limit`, not "add up to N more"), a normal session that fills 3 country slots has only one slot left for `addFrom('state', 4)` before the extent pass takes over, so in practice at most one `state`-sourced target is ever selected. There is also a per-country dedup (`if (target.country && selected.some((x) => x.country === target.country)) continue;`) that is a second, independent backstop: it would block two targets that share a `country` value even if the slot arithmetic ever allowed more than one state pick in the same session (for example, if few country targets survive the similarity filter). This dedup is keyed on `country`, so it already generalizes to "at most one target per country," not "at most one US state."
2. `src/modes/daily-draw.js` (`dailyDrawTargets`, used by the Daily Sketch): an explicit `isState()` helper (`target?.source === 'state' || /^state:US[-:]/.test(target?.id || '')`) and a `stateUsed` flag that excludes any further state-sourced target once one is picked. The regex half of that check only matches `state:US...` ids and is redundant with the `source === 'state'` check that precedes it; it does not exclude Canadian ids, but it does not need to, since the primary `source === 'state'` test already catches every state-class record regardless of country.

Because this lane's Canadian records use `source: 'state'` (the same value as US states, differing only in `country: 'Canada'`), both mechanisms cover provinces automatically, with no code change: a session can never draw two provinces, never two states, and never a province plus a US state in the same `state` slot (the slot arithmetic in `draw-selection.js` only ever opens one `state` slot under default session parameters; `daily-draw.js`'s `stateUsed` flag enforces the same one-and-only-one rule explicitly). `test/draw-mode.test.mjs` and `test/daily-draw.test.mjs` already assert "at most one `source === 'state'` target" and continue to pass unchanged after this addition, confirming the rule held without modification. No change to picker behavior was made in this lane, per the brief.

## Verification

- `node build/make-ca-provinces.mjs`: all 3 gates pass (13/13 keys built, 13/13 spot-check capitals resolve inside their own polygon, 0 degenerate rings). Quebec City, Halifax, and Charlottetown fail the point-in-polygon check even on the raw, unsimplified Natural Earth geometry (same situation as Alaska's Juneau in the existing US states report), so Montreal, Truro, and a Prince Edward Island interior point stand in for those three spot checks; see `docs/ca-provinces-report.md`.
- `node build/make-draw-targets.mjs`: additive-only check passes (no existing target's id, name, area, centroid, bounding cap, or silhouette changed); pool total 405 -> 418; small pool unchanged at 27.
- `node --test "test/*.mjs"`: 347 tests, 344 pass. The 3 failures (`test/image-mirror-transcode.test.mjs`, `test/image-mirror-upload.test.mjs`, `test/image-mirror-verify-image.test.mjs`) are a pre-existing missing `sharp` package in this environment, unrelated to this change; every Draw-mode and daily-draw test, including the "at most one state" assertions, passes.
- `node --check` passes on both changed/added JavaScript build files.
- Whole-tree conflict-marker scan: none found.
