import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');

test('pack placement opens the postcards page without its cover transition', () => {
  const placement = passport.match(/export function openPackPlacement\([^]*?\n}\n\nfunction closePassport/ )?.[0];
  assert.ok(placement, 'openPackPlacement found');
  assert.match(placement, /passportScreen\.classList\.add\('pp-pack-placement'\);\s*openPassportPage\('postcards', false\);/);
  assert.match(css, /\.passport-screen\.pp-pack-placement \.pp-page \{ transition: none; \}/);
});

test('normal page transitions resume after placement ends', () => {
  const placement = passport.match(/export function openPackPlacement\([^]*?\n}\n\nfunction closePassport/ )?.[0];
  assert.ok(placement, 'openPackPlacement found');
  assert.match(placement, /onEnd: \(\) => \{\s*passportScreen\.classList\.remove\('pp-pack-placement'\);\s*ppShelf\.accordion\.set\(ppShelf\.grouping, ppShelf\.grouping === 'none' \? null : live\[live\.length - 1\]\.group\);\s*ppEls\.close\.focus\(\{ preventScroll: true \}\);\s*\}/);
});
