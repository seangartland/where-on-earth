# Build brief: extent expansion wave 3, Sean's picks round 2 (2026-12-05)

Base: current prod main, branch extents-wave3. Commit here, do NOT push or deploy. Zero em dashes.

Waves 1 and 2 are adding extents in parallel. Your changes to assets/extents.json must be ADDITIVE ONLY: new ids, never edit or delete an existing entry (on an id collision at merge time, main wins). Same entry shape, id style, coordinate precision, and simplification as existing entries. Mirror build/make-extents.mjs conventions. Real geometry from named public sources only; never hand-invent a boundary. Anything you cannot source cleanly, skip and record the reason. Quality gates: spherical area computed, no degenerate or sliver geometry, bounds sanity.

## Classes

1. **US land acquisitions (polygons, historical boundaries from NPS, USGS, or an equivalent named historical-boundary source).** louisiana-purchase (1803), thirteen-colonies (about 1775), mexican-cession (1848), oregon-country (1846 boundary), republic-of-texas (1836-1845). Sean approved Louisiana Purchase and the Thirteen Colonies by name and the noteworthy others; Alaska Purchase is excluded as redundant with Alaska itself, and Gadsden as too obscure.
2. **Famous historic regions in Transylvania's vein (polygons).** transylvania (the historic region inside Romania's Carpathian arc), bohemia, lapland (the Sami region across Norway, Sweden, Finland, and the Kola Peninsula), manchuria, anatolia (Asian Turkey, east of the Bosphorus and Dardanelles), provence, normandy, brittany, andalusia, catalonia. Sources: historical-boundary datasets or, where the region is a union of modern admin units, a union of Natural Earth admin-1 polygons; state per entry which you used. Skip any whose boundary you cannot ground in a source (a commonly published regional definition counts when you state it).
3. **Satellite celebrities (small polygons, guessing side).** richat-structure (the Eye of the Sahara, Mauritania; an eroded dome, NOT an impact crater), great-blue-hole (Belize), darvaza-crater (the Darvaza gas crater, Turkmenistan). Boundaries from published feature extents; these are small, so precision matters more than simplification.
4. **Iconic single mountains (polygons).** kilimanjaro, mauna-loa, mount-fuji, mount-etna, mount-ararat, mount-olympus, mount-kenya, mount-rainier. Footprint from elevation or prominence data or the enclosing park boundary where that is the honest footprint; state the definition per entry. Measure the area and let the pools sort them; do not inflate a footprint to reach a threshold.
5. **Famous lines (type line).** berlin-wall, atlantic-wall, via-appia, lewis-and-clark-route, titanic-route (the planned Southampton to New York route to the wreck site), marathon-route (Marathon to Athens), nürburgring (the Nordschleife circuit; use the ASCII-safe id nurburgring if the file convention requires it), gulf-stream (the main current path, from a named oceanographic source), ring-of-fire (the Pacific plate-boundary arc, from the USGS plate-boundary dataset or equivalent), international-date-line (as published, with its zigzags), arctic-circle. Sean's inclusion rule: a line belongs if it fits on one face of the globe zoomed out (the Ring of Fire qualifies from a Pacific-centered view). Magellan's voyage is EXCLUDED by that rule; do not add it. Sources: OSM relations for walls, roads, and the circuit; published route data for the voyages; USGS for the Ring of Fire.
6. **Two straits missed by wave 1 (polygons, marine).** strait-of-gibraltar, mozambique-channel. Skip either if wave 1 already added the same id.

## Explicitly out (Sean ruled these down)

Phantom islands, battle shapes, the Dust Bowl, atomic geography, unclaimed lands, folklore triangles (Bridgewater, Bennington), artificial islands, Magellan's voyage.

## Pools and report

Regenerate assets/draw-targets.json (standing floor 5,000 km2, 85 percent main-part rule) and assets/draw-targets-small.json (extent targets 1,000 to 5,000 km2) with the same builder path the other waves use; if draw-targets-small.json does not exist on your base yet, create it with a sibling script reusing the builder's logic. Full suite node --test "test/*.mjs" passes. Grep for conflict markers; node --check changed JS.

Report (REPORT-EXTENTS4.md): every added extent with id, display name, class, area, part count, source (and the definition used for regions and mountains), pools entered; every candidate skipped with its reason; new totals.
