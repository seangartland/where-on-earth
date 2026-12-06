# Extent expansion wave 3 report

Built 2026-12-05 from `EXTENTS4-BRIEF.md`. The change is additive: five records were added to the 153-record base, with no existing extent record edited or removed. The five corresponding playable cards were converted from point landmarks to extent-backed cards.

## Added extents

Areas are spherical. Polygon part counts are retained outer components after degenerate and sub-millionth sliver removal. Line part counts are mapped member ways retained after simplification.

| id | display name | class | area / length | parts | source and definition | pools entered |
| --- | --- | --- | ---: | ---: | --- | --- |
| `mount-rainier` | Mount Rainier | mountain | 936.563 km² | 1 | [OSM relation 1399219](https://www.openstreetmap.org/relation/1399219); Mount Rainier National Park is the enclosing mountain footprint | none, below 1,000 km² |
| `mount-olympus` | Mount Olympus | mountain | 361.655 km² | 1 | [OSM way 543114765](https://www.openstreetmap.org/way/543114765); Olympus National Park is the enclosing mountain footprint | none, below 1,000 km² |
| `mount-etna` | Mount Etna | mountain | 591.240 km² | 1 | [OSM relation 14398078](https://www.openstreetmap.org/relation/14398078); Etna Regional Park is the enclosing mountain footprint | none, below 1,000 km² |
| `mount-ararat` | Mount Ararat | mountain | 809.665 km² | 1 | [OSM way 126594984](https://www.openstreetmap.org/way/126594984); Mount Ararat National Park is the enclosing mountain footprint | none, below 1,000 km² |
| `berlin-wall` | Berlin Wall | famous line | 148.8 km | 15 | [OSM relation 6651797](https://www.openstreetmap.org/relation/6651797); mapped former course, not the memorial trail | none, line geometry |

All polygon rings have positive spherical area. All retained rings have at least four coordinates. Maximum measured source-to-simplified deviation is at most 2.5 km. The Berlin Wall line has non-zero length; its maximum measured deviation is 0.221 km.

## Skipped candidates

### US land acquisitions

- `louisiana-purchase`, `thirteen-colonies`, `mexican-cession`, `oregon-country`, `republic-of-texas`: skipped. No reproducible NPS, USGS, or equivalent downloadable historical-boundary geometry was established in this build. Modern-state approximations would hand-invent the requested historical borders.

### Historic regions

- `brittany`, `normandy`, `andalusia`, `catalonia`: clean modern administrative definitions were established, but this base has no playable cards with those ids. The repository requires every extent id to have a playable extent card, so geometry-only records were not shipped.
- `transylvania`: skipped. No clean historical-region polygon source was established. The OSM name resolves to Transylvania County, North Carolina, not the Romanian region.
- `bohemia`: skipped. No clean historical-region polygon source was established; the searchable OSM object was the New York place of the same name.
- `lapland`: skipped. The readily available Finnish administrative region omits the requested cross-border Sámi region, so it is not an honest substitute.
- `manchuria`: skipped. No clean historical-region polygon source was established.
- `anatolia`: skipped. The available named object is a point for Asia Minor, not a boundary east of the Bosphorus and Dardanelles.
- `provence`: skipped. No clean commonly published boundary was established. Provence-Alpes-Côte d'Azur is materially broader than historic Provence.

### Satellite features

- `richat-structure`, `great-blue-hole`, `darvaza-crater`: skipped. Published dimensions were available, but no boundary geometry was established. A circle generated from a quoted diameter would violate the instruction not to hand-invent a boundary.

### Mountains

- `kilimanjaro`, `mount-kenya`: clean enclosing national-park boundaries were established, but this base has no playable cards with those exact ids. Geometry-only records were not shipped because they violate the extent-pool invariant.
- `mauna-loa`: skipped. Hawaiʻi Volcanoes National Park also encloses Kīlauea and is not an honest single-mountain footprint; no clean elevation or prominence footprint was established.
- `mount-fuji`: skipped. Fuji-Hakone-Izu National Park includes Hakone, the Izu Peninsula, and the Izu Islands, so it is not an honest single-mountain footprint; no clean elevation or prominence footprint was established.

### Famous lines

- `atlantic-wall`: skipped. It is a dispersed fortification system, and no complete OSM route relation was established.
- `via-appia`: skipped. Searchable OSM results were individual modern-road segments, not a complete Appian Way relation.
- `lewis-and-clark-route`: skipped. No complete published route geometry was established.
- `titanic-route`: skipped. No published planned-route geometry to the wreck site was established; connecting named ports and the wreck would invent a course.
- `marathon-route`: skipped. No published historical route geometry was established.
- `nurburgring`: skipped. The matched OSM way 41395652 is only a 44 m circuit segment, not the Nordschleife. It was rejected after measured QA.
- `gulf-stream`: skipped. No named oceanographic main-current polyline was established in a directly reproducible source.
- `ring-of-fire`: skipped. Plate-boundary data is available, but a reproducible selection defining the editorial Pacific arc was not established without hand-selecting segments.
- `international-date-line`: skipped. No clean published zigzag polyline source was established.
- `arctic-circle`: skipped. It can be computed from a latitude definition, but no published line geometry was established and the brief requires published line data.

### Straits

- `strait-of-gibraltar`: skipped. The existing repository audit found that Natural Earth's five named fragments do not cover the channel or anchor, while OSM has only an open label line and no strait water polygon.
- `mozambique-channel`: a clean OSM marine polygon was established, but the card is quarantined rather than playable on this base. Shipping its geometry would violate the playable extent-pool invariant.

### Explicit exclusions

Alaska Purchase, Gadsden Purchase, Magellan's voyage, phantom islands, battle shapes, the Dust Bowl, atomic geography, unclaimed lands, folklore triangles, and artificial islands were not candidates for addition because the brief explicitly excludes them.

## New totals

- Extents: 158, up from 153.
- Main draw pool: 277 targets. None of this wave's sub-1,000 km² mountain polygons or line entered it.
- Small draw pool: 14 targets. None of this wave's polygons reached its 1,000 km² floor.
- This wave: four polygons and one line, with 0 existing extent records changed or removed.

## Reproduction and verification

- `python3 build/add-extents-wave3.py` fetches the named OSM objects, checks additive-only ids, simplifies and measures them, and writes the new records.
- `node build/make-draw-targets.mjs` regenerates the standing 5,000 km² pool with the 85 percent main-part rule.
- `node build/make-draw-targets-small.mjs` regenerates the 1,000 to 5,000 km² extent pool with the same main-part rule.
- Final test, syntax, conflict-marker, and additive-only checks are recorded in the commit handoff.
