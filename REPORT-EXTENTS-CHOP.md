# Extent chop report

Date: 2026-12-09

## Surgery result

Script retained: `apply-extents-chop.mjs`.

| Store | Before | After |
| --- | ---: | ---: |
| `assets/extents.json` bank | 374 | 319 |
| `assets/extents-quarantine.json` | 39 | 82 |

The original bank was retained as `assets/extents.before-extents-chop.json`.
Every quarantined record was compared with that backup and was byte-equivalent under JSON serialization. All cut slugs are absent from both stores.

### Cut

alaska-triangle, lake-eyre, tonle-sap, lena-delta, irrawaddy-delta, tokaj, rheingau-or-moselle, scoresby-sound, zone-of-silence, barossa-valley, marlborough, piedmont-langhe.

### Quarantined

lake-athabasca, etosha-national-park, simpson-desert, sognefjord, vatnajokull, rioja, qinghai-lake, inca-trail, southern-alps, ethiopian-highlands, dragons-triangle, east-china-sea, lake-balkhash, bass-strait, lake-van, oresund, philippine-sea, tasman-sea, chocolate-hills, denali-national-park, coral-sea, sea-of-okhotsk, xochimilco-mx, orinoco-delta, fiordland-national-park, southern-patagonian-ice-field, stellenbosch, kiel-canal, douro-valley, drakensberg, kola-peninsula, lake-bled, bonneville-salt-flats, timor, guilin-karst, masai-mara, ellesmere-island, zhangjiajie-national-forest-park, bab-el-mandeb, finger-lakes, lencois-maranhenses, altai-mountains, tian-shan.

Skipped: none.

## Pool regeneration

Attempted exactly as directed:

```text
node build/make-draw-targets.mjs
```

Result: failed, so no alternative regeneration was attempted. Exact error:

```text
Error: Invalid package config /home/sean/package.json.
code: 'ERR_INVALID_PACKAGE_CONFIG'
```

The error occurred in Node's `node:internal/modules/package_json_reader` while loading the prescribed builder.

| Pool | Eligible extents before | Eligible extents after | Status |
| --- | ---: | ---: | --- |
| `assets/draw-targets.json` | 259 | 259 | unchanged because regeneration failed |
| `assets/draw-targets-small.json` | 33 | 33 | unchanged because regeneration failed |

`REPORT-POOL2.md` reported 259 eligible extents before the attempted build. Because the builder did not run, the files still contain eligible targets among the 55 ruled slugs: 40 in the main pool and 5 in the small pool. Therefore the requested post-regeneration zero-eligible verification could not pass and the pools are not regenerated.

The Daily guard was already verified by the orchestrator. I relied on that verification that none of the 55 slugs is in the Dec 9 or Dec 10 Daily Sketch picks.
