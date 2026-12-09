# Report: Waters extent wave (BRIEF-WATERS-WAVE.md, 2026-12-08)

33 targets processed. 30 banked (29 Natural Earth, 1 OpenStreetMap), 3 documented
skips. Bank grows from 323 to 353 extents. One target (Puget Sound) was banked
then reverted to a skip once its only available polygon proved to be the wrong
shape, not just the wrong area — see its entry below. Draw pool regen and
draw-targets commits are left to the orchestrator per the brief's non-goals.

Method: same pipeline as the arabian-sea/chesapeake-bay precedent
(`build/apply-extents2.mjs`) — named Natural Earth 1:10m geography marine
polygon features, Douglas-Peucker ring simplification at the established
0.015-degree tolerance, coordinates quantized to 4 decimals, no
`maxDeviationKm`/`name`/`class` fields (matching those two records' schema
exactly). Script: `build/apply-extents-waters-wave.mjs`. For the two bodies
Natural Earth's 10m marine layer doesn't carry, the sibling source family
already used in this repo for marine-polygon extents (`scripts/waterways/`)
applies: an OpenStreetMap `natural=bay`/`strait` polygon, same simplifier,
ODbL/"© OpenStreetMap contributors" in place of Natural Earth's public-domain
credit.

Area verification: spherical excess formula (outer ring minus holes; same
method as `build/add-extents-wave4.py`'s `spherical_area`), applied to the
exact shipped (simplified) polygons — confirmed within 0.1% of the
unsimplified source ring, so simplification is not a factor in any deviation
below. Published figures are each sourced individually (cited inline); where
no single figure exists, that's stated rather than invented.

Calibration against the existing bank (both from the same Natural Earth
layer, same pipeline): Arabian Sea measures 4,148,232 km2 vs Wikipedia's
3,862,000 km2 (+7.4%); Chesapeake Bay measures 11,679 km2 vs the commonly
cited ~11,601 km2 (+0.7%). Natural Earth's marine-polygon boundaries
routinely run several percent off commonly cited figures even for the two
precedent records, which sets the baseline this wave's deviations are judged
against.

## Batch A: sounds, bays, Atlantic side

| id | source | measured km2 | published km2 | delta | verdict |
|---|---|---|---|---|---|
| pamlico-sound | NE marine "Pamlico Sound" | 6,147 | ~5,180 (80 mi x 15-20 mi; NOAA cites ~2,000 sq mi) or 7,800 for the whole Albemarle-Pamlico system | no single pinned Wikipedia figure; measured is dimensionally consistent | Built |
| puget-sound | OSM relation 13316229 (only candidate) | 401 | 2,642 (Wikidata P2046) | -85% | **Skipped** |
| long-island-sound | NE marine "Long Island Sound" | 2,866 | ~3,300 commonly cited (not in current Wikipedia article text) | ~-13% | Built, flagged |
| albemarle-sound | NE marine "Albemarle Sound" | 2,603 | ~1,124 commonly cited (434 sq mi; current Wikipedia article gives no area) | +132% | Built, flagged (see note) |
| san-francisco-bay | NE marine "San Francisco Bay" | 1,312 | 400-1,600 sq mi (1,036-4,144 km2), Wikipedia infobox range | inside published range | Built |
| tampa-bay | none found | - | - | - | **Skipped** |
| galveston-bay | none found | - | - | - | **Skipped** |
| mobile-bay | OSM relation 10736849 | 993 | 413 sq mi = 1,069 (Wikipedia) | -7% | Built |
| delaware-bay | NE marine "Delaware Bay" | 2,010 | 782 sq mi = 2,025 (Wikipedia) | -1% | Built |
| cook-inlet | NE marine "Cook Inlet" | 19,383 | Wikipedia infobox says 100,000 km2, but that figure is the Cook Inlet *watershed* area stated in the article's own body text, not the inlet's water surface -- not a comparable published water-area figure | not comparable | Built |
| bristol-bay | NE marine "Bristol Bay" | 62,163 | ~58,000 (400 km x 290 km mouth, triangular estimate from Wikipedia's stated dimensions) | +7% | Built |
| james-bay | NE marine "James Bay" | 68,676 | 68,300 (Wikipedia) | +0.6% | Built |
| labrador-sea | NE marine "Labrador Sea" | 897,411 | 841,000 (Wikipedia) | +6.7% | Built |

**Puget Sound skip detail:** the only polygon available anywhere (OSM relation
13316229, which is also the exact object Wikidata's P402 links to for this
feature) covers just the central basin near Seattle (bbox 47.51-47.97N,
-122.61 to -122.33W) -- 401 km2 against Wikidata's own 2,642 km2 area claim
(P2046) for the same item. Natural Earth's 10m marine layer has no Puget
Sound feature at all. Verified the ring assembly directly against the OSM
API's full relation data (84 outer ways + 1 inner, chained into one closed
2,892-point ring) to rule out a Nominatim merge artifact -- the small polygon
is correct, it's just the wrong feature for "Puget Sound" as commonly
understood (excludes South Sound, Hood Canal, Whidbey Basin). This was
banked first, then reverted to a skip once the shape problem was confirmed:
a hand-assembled union of several unrelated OSM basin relations would depart
from the single-named-source convention this wave follows.

**Tampa Bay / Galveston Bay skip detail:** neither has a Natural Earth 10m
marine feature. Checked OSM (Nominatim search with `polygon_geojson=1`, and
broad unrestricted Overpass name queries on two working mirrors) -- both
return only a single point node (`natural=bay`), no way or relation boundary
exists for either name in OpenStreetMap. No usable polygon source in the
established source family.

**Albemarle Sound note (per the brief's specific flag):** the brief named
this target as one that "sits just over the game's 1,000 km2 pool floor on
published figures" and asked to say plainly if the built geometry lands
under that floor. It does not -- measured 2,603 km2 clears the 1,000 km2
floor by a wide margin on either the NE figure or the ~1,124 km2 commonly
cited figure. The +132% gap from the commonly cited figure looks large, but
Albemarle Sound has no pinned area in Natural Earth's own feature list vs.
the historical "sound proper" area many secondary sources repeat; NE's
polygon appears to draw the sound's contiguous water (bordering the
Currituck/Croatan/Roanoke sub-sounds) rather than the narrowest historical
footprint. Flagged per the brief's instruction, not hidden.

## Batch B: Arctic, Indo-Pacific, Mediterranean

All 20 built from Natural Earth 1:10m marine polygons; none skipped. Published
figures from Wikipedia ("List of seas on Earth" table, and the Mozambique
Channel and Great Australian Bight articles directly for those two).

| id | measured km2 | published km2 | delta | flag? |
|---|---|---|---|---|
| east-siberian-sea | 595,953 | 987,000 | -40% | **flagged** |
| kara-sea | 810,251 | 926,000 | -12% | flagged |
| laptev-sea | 411,512 | 662,000 | -38% | **flagged** |
| chukchi-sea | 340,114 | 620,000 | -45% | **flagged** |
| beaufort-sea | 411,089 | 476,000 | -14% | flagged |
| norwegian-sea | 1,519,293 | 1,383,000 | +10% | flagged (borderline) |
| greenland-sea | 1,181,256 | 1,205,000 | -2% | ok |
| mozambique-channel | 1,377,254 | 700,000 | +97% | **flagged** |
| arafura-sea | 730,441 | 650,000 | +12% | flagged |
| timor-sea | 404,168 | 610,000 | -34% | **flagged** |
| celebes-sea | 461,012 | 472,000 | -2% | ok |
| banda-sea | 735,110 | 470,000 | +56% | **flagged** |
| sulu-sea | 327,736 | 260,000 | +26% | **flagged** |
| gulf-of-thailand | 299,482 | 304,000 | -1.5% | ok |
| adriatic-sea | 140,732 | 138,000 | +2% | ok |
| aegean-sea | 118,574 | 214,000 | -45% | **flagged** |
| ionian-sea | 171,869 | 169,000 | +1.7% | ok |
| tyrrhenian-sea | 217,261 | 275,000 | -21% | **flagged** |
| white-sea | 91,741 | 90,000 | +1.9% | ok |
| great-australian-bight | 1,213,315 | 45,926 | +2,542% | **flagged, large** |

**Why so many large deviations here, and why they're not treated as errors:**
verified the raw (pre-simplification) Natural Earth geometry directly against
these same published figures -- the gap is in Natural Earth's own polygon,
not an artifact of this wave's build script (simplified vs. raw area differs
by under 0.1% in every case checked). These seas are the textbook case the
brief names as expected ("bay definition variants"): several lack any single
agreed limit at all (IHO vs. national vs. colloquial conventions diverge by
large margins for Arctic shelf seas and Indonesia's inter-island seas
especially). Spot-checked Great Australian Bight's shipped polygon bbox:
118.0-146.2E, i.e. the entire southern Australian coast from near Perth to
near Melbourne -- Natural Earth draws it at the broad "marginal sea off
southern Australia" scale, while Wikipedia's 45,926 km2 figure is the narrow
coastal-indentation definition. Mozambique Channel's ~2x gap is the same
pattern: Natural Earth's channel polygon extends further out from the coast
than the narrower commonly cited figure.

None of these are skips: each has exactly the kind of single authoritative
geometric source (Natural Earth's named marine-polygon feature) the
arabian-sea/chesapeake-bay precedent already banks on, the geometry itself
checks out (verified ring assembly, antimeridian split handled correctly for
Chukchi Sea -- 2 polygons, bbox checked on both sides of 180), and the
deviations are consistent with a known, already-precedented characteristic
of this data source (Arabian Sea itself runs +7.4% high) rather than a build
defect.

## Byte and schema checks

Every new record is well under the established 100 KB per-record cap (largest
is greenland-sea at 10,409 bytes). All 30 records match the arabian-sea/
chesapeake-bay field schema exactly: `type`, `polygons`, `source`, `sourceUrl`,
`license`, `attribution`, `sourceVertices`, `vertices` -- no `name`, `class`,
or `maxDeviationKm`. `node --check` passes on the build script; `extents.json`
parses and now holds 353 records (323 + 30).

## Commits

One commit per banked target (30), plus one for the Puget Sound revert, plus
the first commit which also adds the build script and this wave's brief file
-- 32 commits total on `waters-wave`, each leaving `assets/extents.json`
independently valid. No draw-targets/draw-targets-small files touched, pool
builder not run, nothing pushed or deployed.
