import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const customize = readFileSync(new URL('../src/account/customize.js', import.meta.url), 'utf8');

test('Passport Customize raises the identity editor directly, not an account view', () => {
  assert.match(passport, /import \{ openCustomizer \} from '\.\.\/account\/customize\.js';/);
  assert.match(passport, /account-customize.*openCustomizer/);
  assert.doesNotMatch(passport, /openCustomizerSheet|account\/sheet\.js/);
});

test('the editor raises its own overlay and reserves its loading geometry', () => {
  assert.match(customize, /document\.getElementById\('game'\)\.appendChild\(screen\);/);
  assert.match(customize, /renderCustomizerLoading\(\);/);
});
