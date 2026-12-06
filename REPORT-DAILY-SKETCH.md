# Daily Sketch build report

Built the Daily Sketch selection and session layer around the shipped Practice Draw flow.

## Included

- Stable, versioned Daily Sketch selection from the main Draw pool: five targets per local date, a rolling 29-prior-day exclusion, and no more than one US state per session.
- First-launch target-id recording plus authenticated GET/POST session helpers for `/v1/daily/draw/session`.
- Drawing normalization to 0.01-degree coordinates with an 800-point cap before persistence.
- A Daily wrapper for the existing Draw interaction, scoring, reveal, per-round persistence, Quit save, five-round result total, and Sketch share action.
- `SKETCH_SHARE_LINE` (`where-on.earth/sketch ✍️`) and Daily-format share text.
- Tests covering deterministic seeding, no-repeat behavior, US-state limit, and share text.

## Files changed

- `src/modes/daily-draw.js` (new)
- `src/modes/draw-mode.js`
- `src/core/format.js`
- `index.html`
- `test/daily-draw.test.mjs` (new)

## Verification

- `node --check` passed for every touched JavaScript file.
- `node --test test/*.test.mjs` passed 62 tests. The only failures were the three documented pre-existing image-mirror tests (`transcode`, `upload`, and `verify-image`) because the optional `sharp` package is unavailable.

## Integration note

This checkout does not contain the lane description's existing `src/modes/daily-hub.js` or hub-aligned `src/modes/daily-draw.js`; therefore there was no hub placeholder to replace. `openDailySketch({ date, targets })` is the hub entry point for Play, Resume, and Review wiring when that hub module is present.
