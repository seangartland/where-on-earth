// Seal colours must read on the satellite map (BRIEF-SEAL-MAP-CONTRAST.md).
// The four dark originals sat at terrain brightness; these assertions pin the
// luminance floor and the spacing between each brightened disc and the bright
// discs it could be mistaken for.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SEAL_DISC_COLORS, contrastRatio, relativeLuminance } from '../src/account/seal-palette.js';

const MIN_LUMINANCE = 0.10;
// A defensible "not confusable at a glance" floor: a 1.4 WCAG ratio is a
// visible lightness step on the globe, and every pair below also differs in
// hue, so 1.4 is a conservative lower bound rather than the only separation.
const MIN_NEIGHBOUR_CONTRAST = 1.4;
const NEIGHBOURS = {
  forest: ['lime', 'cyan'],
  navy: ['blue', 'cyan'],
  burgundy: ['red', 'pink'],
  charcoal: ['navy'],
};

test('every seal disc clears the map-terrain luminance floor', () => {
  for (const [disc, hex] of Object.entries(SEAL_DISC_COLORS)) {
    const luminance = relativeLuminance(hex);
    assert.ok(luminance >= MIN_LUMINANCE, `${disc} ${hex} has luminance ${luminance.toFixed(4)}`);
  }
});

test('the four brightened discs stay distinct from their named neighbours', () => {
  for (const [disc, neighbours] of Object.entries(NEIGHBOURS)) {
    for (const neighbour of neighbours) {
      const ratio = contrastRatio(SEAL_DISC_COLORS[disc], SEAL_DISC_COLORS[neighbour]);
      assert.ok(ratio >= MIN_NEIGHBOUR_CONTRAST, `${disc} vs ${neighbour} is only ${ratio.toFixed(2)}`);
    }
  }
});
