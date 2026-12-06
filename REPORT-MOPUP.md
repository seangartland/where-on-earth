# Extent wave 1b mop-up report

This report records the six requested targets as they are built from the local Natural Earth source topology. The island and archipelago records use the repository's Natural Earth v5.1.1 1:10m admin-0 land polygons. Palawan is the single qualifying Palawan island component of the Philippines geometry.

## Target status

| target | status | source and notes |
| --- | --- | --- |
| fiji | built | Natural Earth v5.1.1 1:10m Fiji country land polygons, 44 polygon components and 374 vertices. |
| maldives | built | Natural Earth v5.1.1 1:10m Maldives country land polygons, 176 polygon components and 1,436 vertices. |
| seychelles | built | Natural Earth v5.1.1 1:10m Seychelles country land polygons, 26 polygon components and 218 vertices. |
| palawan | built | Natural Earth v5.1.1 1:10m Philippines land polygons, one Palawan island component and 90 vertices. |
| gobi-desert | skipped | Skipped because no published Gobi Desert or Gobi ecoregion boundary is present in the repository sources, so no administrative approximation was made. |
| patagonia | skipped | Skipped because no published, defensible Patagonia regional boundary is present in the repository sources, and the existing Southern Patagonian Ice Field extent is a different feature. |

## Pool result

`node build/make-draw-targets.mjs` regenerated both pools: 406 main Draw targets and 27 small-extent Draw targets.

Palawan enters the main Draw pool at 11,608 km2. Fiji is guessing-only because its largest component is 58.5% of the multipart extent, below the 85% main-component rule. Maldives and Seychelles are guessing-only because their largest components are below the 1,000 km2 small-pool floor and also fail the multipart rule. None of the new extents enter the small-extent Draw pool.

The regenerated pool artifacts are `assets/draw-targets.json`, `assets/draw-targets-small.json`, and the builder's `REPORT-POOL2.md`.

## Git

The sandbox blocks writes to `.git/index`, so the required per-target commits cannot be created. All changes remain in the working tree for the check lane. No deploy or merge is performed.
