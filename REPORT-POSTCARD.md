# Extent postcards, Phase 1 report

## Delivered selection

The versioned manifest at `assets/extent-postcards/manifest.json` contains these twelve approved polygon extents.

| ID | Name |
| --- | --- |
| `namib` | Namib |
| `kalahari` | Kalahari Desert |
| `mojave-desert` | Mojave Desert |
| `lake-victoria` | Lake Victoria |
| `lake-titicaca` | Lake Titicaca |
| `lake-erie` | Lake Erie |
| `bering-strait` | Bering Strait |
| `bosphorus` | Bosphorus |
| `socotra` | Socotra |
| `great-britain` | Great Britain |
| `santorini-caldera` | Santorini Caldera |
| `alps` | Alps |

No substitutions were required. Every selected card passed the renderer's 98% opaque imagery coverage gate. Tile probes used `curl` with the provider Origin header. The current data join does not supply a semantic display label to the renderer, so all twelve cards use the approved `Extent` fallback stat label.

## Asset sizes

| ID | Full card, bytes | Thumbnail, bytes |
| --- | ---: | ---: |
| `namib` | 9,542 | 2,134 |
| `kalahari` | 17,970 | 3,368 |
| `mojave-desert` | 25,602 | 4,722 |
| `lake-victoria` | 15,190 | 3,562 |
| `lake-titicaca` | 13,252 | 3,452 |
| `lake-erie` | 11,484 | 2,970 |
| `bering-strait` | 8,818 | 2,438 |
| `bosphorus` | 7,236 | 2,014 |
| `socotra` | 13,026 | 2,954 |
| `great-britain` | 12,726 | 2,676 |
| `santorini-caldera` | 8,410 | 2,396 |
| `alps` | 23,464 | 4,346 |

Full cards total 166,720 bytes. Thumbnails total 37,032 bytes. Image assets total 203,752 bytes, or 199.0 KiB. The versioned manifest is 294,749 bytes. The complete Phase 1 deploy payload is 498,501 bytes, or 486.8 KiB.

Sample rendered cards saved in this worktree:

- `assets/extent-postcards/cards/namib.webp`
- `assets/extent-postcards/cards/bering-strait.webp`
- `assets/extent-postcards/cards/santorini-caldera.webp`

## Enable and verification

The feature flag is `extent-postcards`. Sean enables it with `?extent-postcards=1`. It is Passport-only and only returns a manifest-backed polygon extent, so it does not alter pools, earning routes, or city postcards.

`node --test test/*.mjs` passed with 340 tests, 0 failures. The run initially exposed a missing local `sharp` dependency required by unrelated image-mirror tests; `npm ci` in `tools/image-mirror` restored the lockfile-defined test dependency, after which the full suite passed. Conflict-marker search, `node --check` for every changed JavaScript module, and `git diff --check` also passed.
