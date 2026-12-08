import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');

test('Clear glass is the only home treatment', () => {
  assert.doesNotMatch(main, /homevariant|home-visual-/);
  assert.doesNotMatch(css, /home-visual-[abc]/);
  assert.match(css, /\.home-panels > button, \.home-panels > \.passport \{[^}]*rgba\(5,19,48,\.38\)/s);
  assert.match(css, /\.home-panels \.panel-info, \.passport-wordmark, \.passport-level-block \{ text-shadow:/);
});
