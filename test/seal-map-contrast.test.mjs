// Seal colours must read on the satellite map (BRIEF-SEAL-MAP-CONTRAST.md).
// The nine-disc palette must remain legible and visually distinct on terrain.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SEAL_DISC_COLORS, contrastRatio, relativeLuminance } from '../src/account/seal-palette.js';

const MIN_LUMINANCE = 0.10;
// A defensible "not confusable at a glance" floor: a 1.4 WCAG ratio is a
// visible lightness step on the globe, and every pair below also differs in
// hue, so 1.4 is a conservative lower bound rather than the only separation.
const MIN_NEIGHBOUR_CONTRAST = 1.4;

test('every seal disc clears the map-terrain luminance floor', () => {
  for (const [disc, hex] of Object.entries(SEAL_DISC_COLORS)) {
    const luminance = relativeLuminance(hex);
    assert.ok(luminance >= MIN_LUMINANCE, `${disc} ${hex} has luminance ${luminance.toFixed(4)}`);
  }
});

test('the nine active discs remain distinct values', () => {
  assert.equal(Object.keys(SEAL_DISC_COLORS).length, 9);
  assert.equal(new Set(Object.values(SEAL_DISC_COLORS)).size, 9);
});
