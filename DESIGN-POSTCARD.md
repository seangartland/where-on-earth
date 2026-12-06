# Extent postcards: Satellite shape

## Decision

Make a postcard only for the 120 polygon extents in `assets/extents.json`. Its hero is the actual extent outline, filled with a locally generated crop of the existing `s2gm2025` satellite mosaic. The card has a name and exactly one factual line. The collection thumbnail uses the same large, textured silhouette at a smaller size.

This is a new postcard treatment for qualifying extents, not a change to city postcards or to earning. An extent can only be earned through the existing calendar-paced Daily, Daily pack, and Expeditions paths. It must not create a browseable reward, a new pack cadence, or a new acquisition route.

## 1. Image production

### Recommendation: pre-rendered WebP assets, with a small manifest

Generate both image sizes at build time from our `s2gm2025` tiles, then serve static files from the app under `assets/extent-postcards/`. The generator belongs in the production repository as `scripts/extent-postcards/render.mjs`; it runs in the asset-build job after `assets/extents.json` is generated and before deploy. It reads the polygon geometry from that file, requests only `https://tiles.where-on.earth/s2gm2025/{z}/{x}/{y}.jpg?v=2`, mosaics the tiles, clips them to the polygon, and writes a versioned manifest keyed by extent id.

The client receives one finished image and never downloads a tile fan-out, decodes a tile mosaic, or clips a high-vertex polygon during a scroll. The existing provider declaration in `src/globe/surface.js` remains the source of the URL and version, so an imagery refresh causes an intentional postcard rebuild.

| Asset | Pixels | Encoding target | Budget each | All 120 polygon extents |
| --- | ---: | --- | ---: | ---: |
| Full-card texture | 720 x 420 | WebP with alpha, quality 82 | 70 to 120 KB, plan 95 KB | about 11.4 MB |
| Collection thumbnail | 240 x 140 | WebP with alpha, quality 76 | 12 to 22 KB, plan 17 KB | about 2.0 MB |
| Manifest and simplified display paths | n/a | JSON | about 30 KB total | about 30 KB |
| Total deploy payload | n/a | n/a | n/a | about 13.5 MB, cap 16 MB |

The full image is lazy loaded only when an earned extent card opens. The 240 x 140 thumbnail is lazy loaded in the collection grid. Browser cache means a player does not download all 13.5 MB in a normal session.

A cold build should fetch roughly 1,500 to 3,000 tiles across z6 to z8 and complete in 10 to 20 minutes with six concurrent requests. A warm build should take 3 to 6 minutes. The largest cost is static storage and deployment bandwidth, not player CPU. The renderer fails the build if a requested tile is missing, corrupt, or produces an image with less than 98% opaque pixels inside the mask; the report names the extent and missing tile keys.

Pre-rendering costs a modest 13.5 MB of deploy assets and requires a rebuild when imagery changes. It buys stable art direction, no cross-origin canvas risk, and a fast collection. Live canvas rendering would save that storage but would turn one postcard into several network requests, have visible loading states, and make high-vertex masks and tile failures a client concern. Use pre-rendering.

### Render contract

- Build an unwrapped local longitude space for each extent before choosing tiles or projecting points. Tile x values wrap modulo `2^z`.
- Use Web Mercator for the tile mosaic, at z8 by default. Select z7 if the fitted footprint would span more than 1,536 source pixels, and z9 if its shorter bounding-box side would be below 180 source pixels. Never use z10 because `s2gm2025` has limited pilot coverage there.
- Paint the imagery first, then apply an even-odd alpha mask from every exterior ring and interior hole. Do not place a generic satellite rectangle behind the mask.
- Rasterize the silhouette edge at 2x output resolution, then downsample. Apply a 1 px warm off-white keyline on the full card and a 1 px keyline on the thumbnail after downsampling.
- The transparent part of the source is composited over the card's existing dark navy field. No extra labels, coordinates, facts, flags, or category artwork belong in the image asset.
- Emit `assets/extent-postcards/manifest.json` with `id`, full and thumbnail paths, crop transform, imagery version, generated-at value, projected bounds, area in square metres, and a coverage status. The display path is a simplified copy of the existing boundary, not newly authored geography.

## 2. Card and framing rules

The full card is 360 x 244 CSS px in the reward/detail presentation. Reserve a 360 x 158 px art frame from x=12 to 348 and y=28 to 186. The name and stat line occupy x=15 to 345, starting at y=198. On high-density screens the 720 x 420 source preserves this design. The collection tile uses a 112 x 136 CSS px card, with an 88 x 76 px art frame above its one-line name; it uses the 240 x 140 source.

Apply these rules in order, without per-extent hand framing:

1. Convert every polygon ring to unwrapped Web Mercator coordinates. Choose the longitude cut after the largest gap between sorted exterior-ring longitudes, then shift all coordinates into that continuous interval. This prevents Fiji-style antimeridian splits and also gives dispersed island groups one coherent frame.
2. Compute the union bounding box of every exterior ring. Expand it by 8% of its larger dimension on each side. This is the desired geographic crop.
3. Fit that expanded box contain-style into the art frame. The visible polygon must have at least 8% frame padding on all four sides. Never crop the geometry to fill a frame.
4. Clamp the derived geographic scale to z7 through z9 as described in the render contract. If z7 is still more detailed than necessary, retain the contain transform rather than zooming out farther. If z9 is not enough to make a very small extent legible, retain z9 and let the keyline, not invented detail, carry the shape.
5. For a projected aspect ratio wider than 3.2:1, cap the silhouette's rendered width at 96% of the art frame and center it vertically. For a ratio taller than 2.6:1, cap the rendered height at 92% and center it horizontally. These are contain rules, not alternate layouts.
6. Multipart extents use the union box and paint every part. Do not select a primary island, collapse parts, or create inset maps. If the largest part accounts for less than 55% of masked area, use 5% padding instead of 8% so the group reads as one footprint. This specifically keeps archipelagos recognisable.
7. Preserve holes as holes. A lake within an island or an island within a lake must reveal the navy card ground rather than satellite imagery.

The name may wrap to two lines only in the full card. The stat line does not wrap. If a localization or unusually long formatted area would overflow, reduce it to the compact number format below; do not shrink the silhouette or add a second stat line.

## 3. One stat line

The line is always:

`{Type label} · {formatted geodesic area}`

Use the feature's already-known type label and a WGS84 geodesic area computed from the polygon rings during the asset build. Sum exterior-ring areas and subtract holes. Round under 10,000 km² to the nearest 10 km²; from 10,000 to under 1,000,000 km² to the nearest 1,000 km²; at or above 1,000,000 km² to one decimal million km². Use `km²`, not `sq km`.

Exact category formats:

| Feature type | Stat-line format |
| --- | --- |
| Desert | `Desert · {area}` |
| Range | `Range · {area}` |
| Lake | `Lake · {area}` |
| Strait | `Strait · {area}` |
| Island | `Island · {area}` |

For example, the card may say `Desert · 9.2m km²`, but it must not add “largest hot desert,” highest point, length, depth, country count, or coordinates. Those facts are not consistently held in the current extent data. `assets/extents.json` currently supplies geometry and geometry type, while `assets/locations-bank.json` identifies extent items with `kind: "extent"` and `extentType`; the semantic labels above must be read from an existing canonical type field if present in the data join. Where no semantic type field exists for an item, render `Extent · {area}` and record the missing type label in the build report. Do not infer a type from the name.

The `Range` format is specified for any future polygonal range. Current line ranges do not qualify and therefore do not display it.

## 4. Qualification and line extents

Only `type: "polygon"` entries in `assets/extents.json` receive postcards: 120 items. The 33 `type: "line"` entries, including rivers, canals, walls, and line ranges, receive no postcard, no thumbnail, and no placeholder card in this system.

Their existing game play and outline behavior stay untouched. A line needs a separately approved visual direction because filling a zero-area geometry with satellite imagery creates either an arbitrary corridor or an illegible hairline. Do not solve that by buffering the line: the buffer would be invented geography and its area would be misleading.

## 5. Production integration points

The existing code already loads `assets/extents.json` before `assets/locations-bank.json` in `src/main.js`, and `src/game/extents.js` resolves an extent by landmark id. Add the asset manifest as a non-blocking load alongside those files. It must not delay the first playable map.

| Surface | Current module and surface | Extent postcard integration |
| --- | --- | --- |
| Pack result cards | `src/modes/pack.js`, `packSlot()` | When the result item is a qualifying extent, request the extent-card variant rather than the ordinary photo card. The sealed and clue faces remain unchanged. Extent cards enter a future or explicitly enabled extent pack only, never the present city pools. |
| Reusable compact card | `src/meta/postcard-card.js`, `buildPostcardCard()` and `.pp-slot` | Add an explicit extent variant that uses the thumbnail and silhouette markup. Leave the city-photo path intact. |
| Passport collection grid | `src/meta/passport.js`, `passportSlot()` and `renderPassportPage()` | Render earned qualifying extents with the compact extent variant. Its mystery state must retain the current non-spoiling behavior until earned. |
| Passport detail | `src/meta/passport.js`, `fillPostcard()` / `openPostcard()` and `.ppd` | Use the 720 x 420 artwork, name, and one stat line in the detail card. The established flip, earning tier, history, closest-guess data, and share behavior remain shared. |
| Pack registry and collection sections | `src/meta/passport-packs.js`, `passportPackSections()` and `packCardNumberMap()` | Add an `extents` section only when an extent pack is product-approved. Its numbered cards follow the same registry rule. |
| Pack membership and opening | `src/meta/pack-store.js`, `src/modes/pack.js` `PACKS` / `poolFor()` | Add an explicit qualifying-polygon pool and pack type only after Sean approves the product decision below. Do not fold extents into Capitals or World Cities. |
| Existing city postcard surfaces | `src/meta/postcard-card.js` full `.pp-post`, Daily reveal and city Passport slots | No visual or behavior change. They continue using their existing images and copy. |

This covers everywhere city postcards appear as reusable cards today: the Passport grid/detail and pack result cards. Daily and Expeditions use the same underlying visit and postcard earning path, but this proposal only swaps the resulting card presentation when the earned item is a qualifying extent. It does not add a new Daily, Daily pack, or Expedition surface.

## 6. Build plan

### Phase 0: deterministic data and renderer proof

Build the geodesic-area helper, unwrapped projection, clipping renderer, manifest schema, and coverage report. Render six test cases: Sahara, Lake Baikal, Bering Strait, an island, a multipart archipelago, and an antimeridian case. Verify all 120 polygons render, all 33 lines are excluded, and every masked pixel has imagery.

Sean sees a contact sheet with full card, thumbnail, frame diagnostics, tile zoom, and asset byte size for every polygon. Nothing is visible in production.

### Phase 1: first shippable slice

Ship the renderer output plus the Passport detail and collection-grid variants for 12 deliberately varied polygon extents, behind an extent-postcard feature flag. The source selection stays exactly as it is; already earned qualifying extent visits gain the visual treatment, but no new earning route appears.

Sean sees twelve real satellite-shape postcards in Passport, with correct small silhouettes in the grid, and can approve legibility on a phone. This is the first shippable slice because it proves the experience without a new pack or cadence decision.

### Phase 2: full polygon catalogue

Render and publish all 120 qualifying assets, enable the variant for every qualifying earned extent, and add build gates for image dimensions, alpha coverage, file-size budget, tile coverage, antimeridian continuity, and visual-diff baselines.

Sean sees a complete extent collection wherever an extent is already earned. Lines remain absent by design.

### Phase 3: pack exposure, only after product approval

Add a dedicated Extents pack definition, pool, Passport pack section, artwork, and calendar-paced availability using `src/meta/pack-store.js`, `src/modes/pack.js`, and `src/meta/passport-packs.js`. Preserve the existing pack stamina and no-new-surface rule.

Sean sees an Extents pack only in the same calendar-paced places already authorized for postcard earning. This phase is optional and should not block Phases 0 through 2.

### Risks and mitigations

- Tile coverage gaps: preflight each requested tile and fail with a precise report. Hold a previous successful asset for a temporary tile outage, marked stale in the manifest. Do not silently substitute external imagery or a generic texture.
- Polar extents: Web Mercator becomes visually extreme near its latitude limit. Clamp input latitude to the provider's Mercator limit, use z7, and contain the projected footprint. Add a polar contact-sheet review gate before release.
- Antimeridian and wide island groups: use the largest-gap longitude cut and wrapped tile x values before bounds calculation. Test both a dateline-crossing synthetic fixture and actual multipart geography. Never compute a 358-degree bounding box.
- Tiny, diffuse, or extremely thin polygons: retain the geometry and keyline at the prescribed z7 to z9 range. If it remains unreadable at thumbnail size, it is still a valid silhouette, not an excuse for a hand-drawn icon.
- Imagery refreshes: retain the current manifest version with its assets until a complete replacement build passes. The tile URL version is recorded in the new manifest for reproducibility.

## Decisions Sean must make

Approve Phase 1 as Passport-only for twelve polygon extents before adding a new pack. Lean: approve, because it validates the visual system without changing progression.

Approve a dedicated Extents pack in Phase 3, rather than adding extents to city packs. Lean: dedicated pack, because the silhouette reward has a distinct collection identity.

Approve the `Extent` fallback label until a semantic type field is complete for every polygon. Lean: approve, because it keeps every visible fact truthful and avoids name-based inference.
