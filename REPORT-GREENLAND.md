# Greenland label fix: report (finished by M directly, 2026-12-08)

Sean's ruling (2026-12-08): locations in Greenland say Greenland and
use the Greenland flag. The two sonnet lanes died without delivering;
M verified their partial diff and finished the remainder directly at
Sean's direction.

## What shipped

- assets/locations.json: Ilulissat, Nanortalik, Nuuk, Qaqortoq now
  carry country "Greenland" (were "Denmark"). Nanortalik and Qaqortoq
  clues fixed to "Greenland" with the Greenland flag, matching
  Ilulissat and Nuuk. None of the four appears in
  assets/locations-bank.json, so no bank change was needed.
- src/core/format.js: COUNTRY_FLAGS gains Greenland.
- build/make-country-outlines.mjs: MEMBERS gains Greenland: ["GRL"];
  Denmark keeps ["DNK", "GRL", "FRO"], so a Denmark reveal still
  outlines the whole kingdom while a Greenland reveal now outlines
  Greenland alone. assets/country-outlines.topo.json regenerated.
- test/daily-selection.test.mjs: regression test, no location inside
  Greenland's bounding box may be labeled Denmark.
- src/modes/tap-country.js: comment correction only.

## Verification

- Suite: 443 pass / 446, only the 3 pre-existing sharp failures.
- Harness captures (seeded completed Pin day, Nuuk round 1, Review):
  BEFORE (prod main): results row reads "Nuuk, Denmark" with the
  Greenland flag, the mismatch Sean reported. AFTER: "Nuuk,
  Greenland" with the Greenland flag. Captures in shots-greenland/
  (before-results.png, after-results.png, before-reveal.png,
  after-reveal.png). The review card title comes from the clue, which
  already said Greenland in both builds; the country label, flag
  fallback, daily country-diversity rule and outline key all read
  the country field fixed here.

## Territory scan (report only, no changes made)

Same pattern (place in a distinct territory, country names the
sovereign), found in locations.json and locations-bank.json:
- Puerto Rico: 1 (San Juan; clue already says Puerto Rico with its
  flag; country United States; outline already grouped under the US)
- French Polynesia: 3 (Papeete, Tahiti, Bora Bora; country France)
- New Caledonia: 1 (Noumea; country France)
- Gibraltar: 1 (Rock of Gibraltar; country United Kingdom)
- Falkland Islands: 1 (country United Kingdom)
No locations found for Faroe Islands, Guam, French Guiana, Bermuda
and the other boxes checked. Sean to rule on whether these get the
Greenland treatment as a batch.
