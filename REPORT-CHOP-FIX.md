# Extents chop follow-on report

## Suite verification

`node --test test/*.test.mjs` before changes: 86 test files, 79 passed, 7 failed.

The seven baseline failures were the three missing-`sharp` image-mirror
tests, `draw-small-mode`, `pack-pools`, and two tests that imported
`build/make-draw-targets.mjs` and hit its stale additive-only guard.

`node --test test/*.test.mjs` after changes: 86 test files, 83 passed, 3
failed. The remaining failures are only the known missing-`sharp` tests:
`image-mirror-transcode`, `image-mirror-upload`, and
`image-mirror-verify-image`.

## Landmark quarantine

- Active landmark bank: 478 to 461 records.
- Landmark quarantine bank: 245 to 262 records.
- All 17 requested IDs were moved.
- Backup retained in this workdir: `locations-bank.json.pre-chop-fix.backup`.
- Byte identity check: PASS. Each quarantined record's serialized JSON is
  byte-identical to its record in the backup.
- No requested entry was left in place.

The catalog checks now read the active and retained quarantine data where
they validate historical water and mountain records. Active gameplay pools
continue to use only `assets/locations-bank.json`.

## Changed files

- `assets/locations-bank.json`
- `assets/locations-bank-quarantine.json`
- `test/draw-small-mode.test.mjs`
- `test/pack-pools.test.mjs`
- `build/make-draw-targets.mjs`
- `tools/image-mirror/src/expected-inventory.js`
- `REPORT-CHOP-FIX.md`

The builder guard separates direct CLI generation from importing its exported
pure evaluator. The image inventory snapshot was updated for the record move;
the total inventory union remains unchanged.
