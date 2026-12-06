# Report: Canadian province targets now show their true outline at the Draw reveal

Branch `province-outline-fix`, on top of prod main e147117. Both commits
pushed to the github remote.

## The change

**`src/modes/draw-mode.js`, `showTruth`.** The region key is now built from
the target's country, not assumed to be a US state:

    else if (target.source === 'state') {
      const prefix = target.country === 'Canada' ? 'CA' : 'US';
      host.showRegionOutline(`${prefix}-${target.stateCode}`, { lat, lng }, true, onComplete);
    }

**`src/globe/surface.js`.** Added a lazy LOAD entry beside `states`:

    provinces: { url: 'assets/ca-provinces.topo.json', size: 160773 },

**`src/globe/outlines.js`.** Added a third store, `provinceData` (plus
`provinceGeoms`), loaded and decoded on the same lazy path as `stateData`
(`provincesP`, started from `initOutlines()` right after `statesP`). Extended
the two places that resolve a key against the stores:

- `dataFor(key)`: countryData, then stateData, then provinceData.
- `countryGeom(key)`: same order.

`countryData`/`countryBands` are untouched; `CA-` keys only ever enter
`provinceData`, so the Passport's countryIndex/countryBands still never see
them, same invariant as `stateData`.

`showRegionOutline`'s immediate-placement gate now fires on either store
being loaded (`if (stateData || provinceData) placeRegionOutline(...)`), so a
CA- want placed while only provinceData has landed resolves immediately
instead of waiting on a store it doesn't need. The want-replay on data
arrival mirrors the existing states pattern exactly:

- `statesP` completion: unconditionally replays a pending `regionOutlineWant`
  (unchanged, this already covered either key family since placeRegionOutline
  just no-ops if the key isn't there yet).
- `provincesP` completion (new): same unconditional replay.
- `countriesP` completion: its existing second-chance replay was guarded on
  `stateData` alone; widened to `stateData || provinceData` so a 'CA-' want
  isn't stranded if countries happens to finish after provinces but the
  earlier provincesP completion ran before the want was set.

No changes to `main.js`: it re-exports `showRegionOutline` as-is, and nothing
in `modeHost` or the boot-time `Promise.allSettled` gate needs `provinceData`
or `provincesP` directly for this fix.

## How the 13 CA- keys resolve now

All 13 come from `assets/ca-provinces.topo.json`'s own `keys` map, confirmed
by the decode test below:

CA-BC, CA-AB, CA-SK, CA-MB, CA-ON, CA-QC, CA-NB, CA-YT, CA-NU, CA-NL, CA-NS,
CA-NT, CA-PE.

Each target's `stateCode` (verified against `assets/draw-targets.json`, e.g.
`state:prince-edward-island` carries `country: "Canada"`, `stateCode: "PE"`)
now combines to the matching `CA-` key in `showTruth`, which `countryGeom`
resolves against `provinceData` once it lands. Prince Edward Island
specifically: `CA-PE`, verified end to end by the decode test.

## Tests added

- `test/draw-mode.test.mjs`: two new tests extract `showTruth` from source
  (same technique `test/daily-streak.test.mjs` uses for
  `finishStreakForDate`, since `draw-mode.js` cannot be imported directly in
  node, it pulls in the globe/three stack). One asserts a Canada state target
  (`country: 'Canada'`, `stateCode: 'PE'`) calls `host.showRegionOutline`
  with `'CA-PE'`; the other asserts a US state target still gets `'US-CA'`.
- `test/ca-provinces-decode.test.mjs`: a new data test. `outlines.js` also
  cannot be imported directly in node for the same reason, so
  `decodeCountries`, `ringBox`, and `mergeBoxes` are extracted from source the
  same way; `ringExtent` (decodeCountries' one free variable, imported from
  `surface.js`, which also cannot be imported in node) is stubbed, since this
  test only checks that each key resolves to real decoded geometry, not ring
  extents. It decodes `assets/ca-provinces.topo.json` and asserts all 13 CA-
  keys map to units with real polygons, plus a dedicated check that CA-PE
  decodes to a bounded polygon with more than two points.

## Test results

`node --test test/*.test.mjs` from the repo root: 370 tests, 367 pass, 3 fail.
The 3 failures are the pre-existing sharp image-mirror files named as
acceptable in the brief (`test/image-mirror-transcode.test.mjs`,
`test/image-mirror-upload.test.mjs`, `test/image-mirror-verify-image.test.mjs`);
unrelated to this change. All 4 new tests pass.

`node --check` ran clean on every changed file (`src/globe/surface.js`,
`src/globe/outlines.js`, `src/modes/draw-mode.js`,
`test/draw-mode.test.mjs`, `test/ca-provinces-decode.test.mjs`).

Import cycle check: ran a DFS over the full `src/` import graph (no `madge`
installed in this sandbox, so a one-off script walked every relative import
in `src/**/*.js`); no cycles found. This change added no new import
statements between modules, only new exports and logic inside files that
already import each other the same way, so no new cycle was possible either.

## Commits

- `7f60890` Load the Canadian province outlines and resolve CA- keys at reveal
- `74c777a` Add regression tests for the Canada province outline reveal fix

Both pushed to `province-outline-fix` on the github remote. No deploy was
run, per the brief; the orchestrator merges and deploys.

## Adjacent finding (reported, not fixed)

The Pin reveal's region-key path has the same US-only assumption, but by
design, not by the same bug. `src/core/format.js`, `regionKey(item)`:

    const key = outline.replace('.', '-');
    return /^US-[A-Z]{2}$/.test(key) ? key : null;

This hard-codes the `US-XX` pattern and returns `null` for anything else, so
a Canadian city answer in Pin mode never gets a region outline at all, not
even a wrong one. Per the brief, Pin province outlines were a US-only design
choice, so this is not touched here. Flagging only so it's not mistaken for
the same root cause as the Draw/Sketch bug if it comes up again.

Also worth noting: `assets/draw-targets.json` had an unrelated single-line
`generatedAt` timestamp change appear in the working tree partway through
this session (something else in the shared workspace regenerated it); it was
reverted before committing since it is unrelated to this fix.
