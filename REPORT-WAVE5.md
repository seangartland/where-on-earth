# Wave 5 report: landform and region extents (all 26 original targets)

Ship summary (verified 2026-12-09 check-back): 21 built, 5 duplicate-dropped, 0 skipped.
Bank on branch wave5-landforms: 323 (base main) to 344, exactly +21 entries,
no existing entry changed. The first 15 were recovered from the dead VM lanes'
working tree, verified (+15, no existing entry changed) and committed as
17e49bc. The last 6 were built on the Pi (pi-ladder, label woe-wave5-tail)
and pulled back as per-target files under pi-tail/targets/; full per-target
detail for those 6 is in pi-tail/REPORT-WAVE5-TAIL.md, summarized below.
Measured areas are spherical areas (Earth radius 6371.0088 km) computed from
the shipped simplified geometry in this check-back.

## Built: first 15 (recovered, commit 17e49bc)

| Slug | Measured area (km2) | Source (from the record) |
|---|---|---|
| gobi-desert | 1,283,145.7 | RESOLVE Ecoregions 2017, union of the four ecoregions covering the modern Gobi as described at Wikipedia "Gobi Desert" (Eastern Gobi desert steppe, Gobi Lakes Valley desert steppe, Alashan Plateau semi-desert, Great Lakes Basin desert steppe); RESOLVE has no single "Gobi desert" ecoregion |
| arabian-desert | 850,042.8 | RESOLVE Ecoregions 2017, Arabian desert ecoregion |
| sonoran-desert | 226,543.9 | RESOLVE Ecoregions 2017, Sonoran desert ecoregion |
| great-victoria-desert | 427,294.0 | RESOLVE Ecoregions 2017, Great Victoria desert ecoregion |
| tibetan-plateau | 1,475,460.6 | RESOLVE Ecoregions 2017, union of the four ecoregions named for the Tibetan Plateau |
| deccan | 1,087,643.5 | RESOLVE Ecoregions 2017, union of all six ecoregions whose name contains "Deccan" |
| mesopotamia | 204,501.1 | RESOLVE Ecoregions 2017, Mesopotamian shrub desert ecoregion (Tigris-Euphrates alluvial plain) |
| altiplano | 255,650.6 | RESOLVE Ecoregions 2017, Central Andean dry puna ecoregion |
| sahel | 3,741,379.6 | RESOLVE Ecoregions 2017, Sahelian Acacia savanna ecoregion. Published, checkable definition: exactly that one named ecoregion in the public RESOLVE Ecoregions 2017 dataset |
| eurasian-steppe | 4,275,116.9 | RESOLVE Ecoregions 2017, union of the 13 named steppe/grassland ecoregions forming the contiguous Pontic-to-Manchurian belt described at Wikipedia "Eurasian Steppe", with the four other Palearctic biome-8 ecoregions explicitly excluded (see record source string, quoted in full in pi-tail/REPORT-WAVE5-TAIL.md). Published, checkable definition |
| colorado-plateau | 136,412.1 | CEC/EPA North American Terrestrial Ecoregions Level III, "Colorado Plateaus" ecoregion |
| kunlun | 283,196.9 | GMBA Mountain Inventory v2, standard extent, Kunlun Mountains |
| sierra-nevada | 63,879.9 | GMBA Mountain Inventory v2, standard extent, Sierra Nevada, United States row only (Spain/Argentina rows excluded by CountryISO) |
| cascade-range | 115,264.6 | GMBA Mountain Inventory v2, standard extent, Cascade Range, Canada/US rows merged (unrelated New Zealand row excluded by CountryISO) |
| balearic-islands | 5,023.6 | GADM 4.1 Illes Balears admin-1 autonomous community |

## Built: Pi tail 6 (detail in pi-tail/REPORT-WAVE5-TAIL.md)

| Slug | Measured area (km2) | Published comparison | Verdict |
|---|---|---|---|
| lake-ladoga | 17,956.7 | 18,135 km2 including islands (ILEC) | pass, within 1.0% |
| burgundy | 31,658.0 | 31,582 km2 (former Bourgogne region) | pass, +0.24% |
| anatolia | 755,815.1 | 756,000 km2 Asian Turkey (Britannica) | pass, -0.02%; built from GADM Turkey admin-0 minus European Turkey on the Dardanelles/Marmara/Bosphorus divide, straits from OSM relations 8926171/8926172 |
| patagonia | 1,018,308.6 | 1,043,076 km2 (Wikipedia total) | pass with scope note, -2.37%; undisputed provinces/regions only, sub-2 km2 fjord islets dropped |
| canadian-shield | 4,638,136.7 | ~4,828,000 km2 Canada+US exposures; "close to 5,000,000 km2" incl. lakes/islands | pass; shipped polygon is the NRCan Physiographic Regions of Canada (2019) "Canadian Shield" region, Canada-only by design |
| maghreb | 5,544,510.5 | 5,782,141 km2 summed member areas | pass, -4.1%. Ships under the published, checkable gate: GADM 4.1 admin-0 union of the five founding Arab Maghreb Union member states (1989 Treaty of Marrakesh: Morocco, Algeria, Tunisia, Libya, Mauritania) |

## Duplicate-dropped (5, never shipped under the wave-5 slug)

- galapagos: duplicates existing bank entry galapagos-islands. Built copy dropped.
- orkney: duplicates existing bank entry orkney-islands. Built copy dropped.
- tien-shan: duplicates existing bank entry tian-shan. Built copy dropped.
- caucasus: duplicates existing bank entry caucasus-mountains. Never built.
- zagros: duplicates existing bank entry zagros-mountains. Never built.

## Skipped

None. All 26 original targets are accounted for: 21 built, 5 duplicate-dropped.
