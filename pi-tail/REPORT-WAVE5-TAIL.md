# Wave 5 tail build report

Non-interactive build of the last six wave-5 targets, on the Pi.
All six targets built in the required order and banked; the slim seed in
`assets/extents.json` grew additively from 338 to 344 records (six additions,
nothing replaced). Per-target records are in `targets/<slug>.json`.

Build tooling: `build/add-extents-wave5.py` for lake-ladoga, burgundy,
patagonia and maghreb; `build/tail-build.py` for anatolia and canadian-shield
(see each section for why). Sources were cached under `.build-tmp/wave5`,
the venv is `.build-tmp/venv`. Areas below are the builder's spherical area
(WGS84 lon/lat rings, Earth radius 6371.0088 km), measured on the shipped
simplified geometry.

---

## lake-ladoga

- Source: Lake Ladoga water body via OpenStreetMap relation 21149039.
  `https://www.openstreetmap.org/relation/21149039` (ODbL).
- Measured spherical area: **17,956.7 km²**.
- Published figure: **18,135 km²** including islands (ILEC World Lake
  Database; 17,700 km² excluding islands, Britannica).
- Verdict: **pass.** Measured area is within 1.0% of the 18,135 km²
  including-islands figure (and within 1.5% of the 17,700 km² land-only
  figure); the OSM water-body relation encloses the islands, so the
  including-islands comparison is the right one.

## burgundy

- Source: Historic region of Bourgogne (pre-2016 French région) via
  OpenStreetMap relation 27768. `https://www.openstreetmap.org/relation/27768`
  (ODbL).
- Measured spherical area: **31,658.0 km²**.
- Published figure: **31,582 km²** (former Bourgogne administrative region;
  Wikipedia, Larousse, INSEE-derived listings).
- Verdict: **pass.** +0.24% against the published figure.

## anatolia

- Source: GADM 4.1 Turkey admin-0 country polygon, with European Turkey
  removed on the standard Europe/Asia divide (Aegean → Dardanelles → Sea of
  Marmara → Bosphorus → Black Sea). The two narrow crossings use the
  Dardanelles (OpenStreetMap relation 8926172) and Bosphorus (OpenStreetMap
  relation 8926171) strait polygons. `https://gadm.org/data.html` (GADM
  license), strait crossings ODbL.
- Build note: the stock `job_anatolia` in `build/add-extents-wave5.py` reads
  the two strait polygons out of `assets/extents.json`, but this workdir's
  bank is the slim, geometry-free seed, so that job raised `KeyError:
  'polygons'`. The same two OSM strait relations were therefore fetched
  directly and the identical dividing-line construction was run in
  `build/tail-build.py`.
- Measured spherical area: **755,815.1 km²**.
- Published figure: **756,000 km²** for the Asian part of Turkey
  (Britannica; McColl 2014 gives 756,202 km²). The narrower Wikipedia
  infobox figure of 537,886 km² is a different, tighter boundary
  (Gulf of Alexandretta–Black Sea line), not this one.
- Verdict: **pass.** −0.02% against the 756,000 km² Asian-Turkey figure;
  the definition matches the published 756,000 km² extent.

## patagonia

- Source: GADM 4.1 admin-1 union of the provinces/regions Wikipedia
  "Patagonia" places undisputedly in the region: Argentina's Neuquén,
  Río Negro, Chubut, Santa Cruz and Tierra del Fuego provinces, plus Chile's
  Aysén and Magallanes regions. `https://gadm.org/data.html`
  (GADM license).
- Measured spherical area: **1,018,308.6 km²**.
- Published figure: **1,043,076 km²** (Wikipedia "Patagonia" total).
- Verdict: **pass with scope note.** −2.37% against the published total.
  The gap is expected and deliberate: the build uses only the undisputed
  provinces/regions (it excludes southern Buenos Aires province and Chile's
  Palena/Los Lagos/Los Ríos) and drops sub-2 km² islets along the Chilean
  fjord coast. The shipped extent is the conservative, defensible subset.

## canadian-shield

- Source: Natural Resources Canada, *Physiographic Regions of Canada*
  (2019), "Canadian Shield" physiographic-region polygon, Regions layer,
  OBJECTID 3.
  `https://open.canada.ca/data/en/dataset/a3dfbaf4-1b20-4061-aa0a-e7a79953f52d`
  (Open Government Licence – Canada). Retrieved from the NRCan
  `phys_reg_en` ArcGIS REST service.
- Build note: `build/add-extents-wave5.py` has no `canadian-shield` job, so
  the record was built in `build/tail-build.py` from the published NRCan
  polygon, using the same record helpers.
- Measured spherical area: **4,638,136.7 km²**.
- Published figures: **~4,828,000 km²** for the Precambrian shield of Canada
  plus the US exposures (Stockwell, *Encyclopedia of Earth Science*);
  **"close to 5,000,000 km²"** for the Canadian Shield including freshwater
  lakes and Arctic islands (The Canadian Encyclopedia); **8,000,000 km²**
  for the whole shield including Greenland (Britannica).
- Verdict: **pass.** −3.9% against the 4,828,000 km² Canada+US figure and
  −7.2% against "close to 5 million km²"; the shipped polygon is the
  NRCan Canada-only physiographic region, so it sits exactly where expected
  below figures that add US/Greenland area. Not comparable to the 8,000,000
  km² whole-shield number by design.

## maghreb

- Gate: **shipped, because the boundary rests on a published, checkable
  definition.** The Arab Maghreb Union (UMA) was created by the 1989 Treaty
  of Marrakesh, whose founding and current members are Algeria, Libya,
  Mauritania, Morocco and Tunisia. Membership is a verifiable treaty fact,
  so the union of those five states is a checkable boundary definition (the
  brief's named candidate definition).
- Source: GADM 4.1 admin-0 union of the five founding Arab Maghreb Union
  member states: Morocco, Algeria, Tunisia, Libya and Mauritania.
  `https://gadm.org/data.html` (GADM license). GADM's Morocco polygon is
  Morocco proper and does not include Western Sahara, consistent with the
  AMU membership list (Western Sahara/SADR is not a member).
- Measured spherical area: **5,544,510.5 km²**.
- Published figure: the five members' published areas sum to **5,782,141
  km²** (Morocco 446,550 excluding Western Sahara; Algeria 2,381,741;
  Tunisia 163,610; Libya 1,759,540; Mauritania 1,030,700).
- Verdict: **pass.** −4.1% against the summed national figures; the
  shortfall is GADM boundary generalisation and the spherical vs. reported
  planimetric measurement, not a missing member. The definition is the
  treaty membership and is independently checkable.

---

## Published definitions behind the already-banked judgment entries

These restate the definitions behind the two judgment calls already in the
bank (their source strings are quoted verbatim from `examples.json`).

### sahel

> "RESOLVE Ecoregions 2017, Sahelian Acacia savanna ecoregion"

Checkable in one line: RESOLVE Ecoregions 2017 is a public, versioned GIS
dataset, and the boundary is exactly one named ecoregion
("Sahelian Acacia savanna"), so it is reproducible from that single record.

### eurasian-steppe

> "RESOLVE Ecoregions 2017, union of the 13 named steppe/grassland ecoregions
> in the Palearctic realm forming the contiguous Pontic-to-Manchurian belt
> described at Wikipedia \"Eurasian Steppe\" (Pontic, Kazakh x3, Emin Valley,
> Alai-Western Tian Shan, Tian Shan foothill, Altai, Sayan, South Siberian,
> Selenge-Orkhon, Daurian forest steppes, Mongolian-Manchurian grassland);
> excludes other Palearctic biome-8 ecoregions outside this belt (Al-Hajar in
> Oman, Faroe Islands, Syrian xeric grasslands, Gissaro-Alai open woodlands)"

Checkable in one line: it enumerates the exact 13 RESOLVE ecoregion names
that are unioned and names the four biome-8 ecoregions explicitly excluded,
so the resulting footprint is reproducible from the public dataset without
any discretionary boundary drawing.
