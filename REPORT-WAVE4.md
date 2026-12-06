# Extent expansion wave 4 report

Built 2026-12-06 from `EXTENTS-WAVE4-BRIEF.md`. The change is additive: ten new
polygon records were added to the 283-record extent bank. Existing records were
not edited or removed.

## Added extents

Areas are spherical areas of the shipped outer components. Each geometry is a
GADM 4.1 admin-1 selection dissolved before simplification; Tibet is explicitly
the Tibet Autonomous Region.

| id | display name | area km2 | parts | source or definition | pools entered |
| --- | --- | ---: | ---: | --- | --- |
| `bavaria` | Bavaria | 70,328 | 1 | GADM 4.1 Bayern admin-1 | main |
| `tibet` | Tibet Autonomous Region | 1,132,710 | 4 | GADM 4.1 Xizang, Tibet Autonomous Region admin-1 | main |
| `crimea` | Crimea | 27,079 | 8 | GADM 4.1 Crimea plus Sevastopol admin-1 | main |
| `darfur` | Darfur | 512,062 | 1 | GADM 4.1 union of Central, East, North, South and West Darfur states | main |
| `donbas` | Donbas | 53,495 | 2 | GADM 4.1 union of Donetsk and Luhansk oblasts | main |
| `flanders` | Flanders | 13,813 | 4 | GADM 4.1 Vlaanderen, the Flemish Region admin-1 | main |
| `basque-country` | Basque Country | 7,510 | 3 | GADM 4.1 País Vasco autonomous community admin-1 | main |
| `punjab-india` | Punjab, India | 50,275 | 1 | GADM 4.1 Punjab state admin-1 | main |
| `punjab-pakistan` | Punjab, Pakistan | 205,937 | 1 | GADM 4.1 Punjab province admin-1 | main |
| `ireland-island` | Island of Ireland | 84,018 | 869 | GADM 4.1 Republic of Ireland plus Northern Ireland land components | main |

## Skipped candidates

- `prussia`: CShapes 2.0 and HGIS Germany were not available as a reproducible
  downloadable 1871 geometry in this checkout. No modern-admin approximation was substituted.
- `iraqi-kurdistan`: GADM 4.1 contains Arbil, Dihok and As-Sulaymaniyah, but no
  Halabja admin-1 unit. Shipping the three-governorate subset would not meet the requested definition.
- `navajo-nation`: the Census TIGER AIANNH boundary archive was not available in
  the source bundle, so no other tribal-boundary geometry was substituted.
- `kashmir`: the available GADM units do not encode the requested 1947 princely-state
  disputed-area union, and no Natural Earth disputed-area selection was bundled.
- `holland`: GADM 4.1's level-1 Netherlands download did not provide a usable
  South Holland polygon including inland water alongside North Holland; a dry-land substitute was rejected.
- `yorkshire`: Historic County Borders Project geometry was not available in the checkout.
- `cornwall`: the required ONS boundary was not available in the checkout, so the
  Isles of Scilly exclusion was not approximated.
- `siberia`: skipped plainly. GADM supplies oblast boundaries but not the official
  Siberian and Far Eastern Federal District outlines; therefore the required
  dissolve could not be made and verified as one clean outline.
- `the-outback`: ABS ASGS Remoteness Area geometry was not available in the source
  bundle, so Remote plus Very Remote classes were not approximated from settlement density.
- `death-valley-national-park`, `denali-national-park`, and
  `great-smoky-mountains-national-park`: WDPA boundary data was not available in
  the checkout. OSM park relations were rejected because they are not the named WDPA source.

## Totals and checks

- Extents: 293, up from 283.
- Main draw pool: 386 targets, including all ten additions.
- Small draw pool: 25 targets. None of this wave falls in the 1,000 to 5,000 km2 band.
- The five largest added geometries, Tibet, Darfur, Punjab Pakistan, Ireland and
  Bavaria, were checked for non-degenerate coordinates and finite longitude and latitude bounds.
- `build/add-extents-wave4.py` rejects empty geometry and source-ID collisions,
  dissolves source features, and records simplification deviation.
