import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../src/account/sheet.js', import.meta.url), 'utf8');
const capture = readFileSync(new URL('../shots-customize-fix/capture.mjs', import.meta.url), 'utf8');

test('Passport Customize raises an existing account sheet and reserves its loading geometry', () => {
  assert.match(passport, /window\.addEventListener\('woe-open-passport', \(\) => openPassport\(\)\)/);
  assert.match(passport, /account-customize.*openCustomizerSheet/);
  assert.match(sheet, /document\.getElementById\('game'\)\.appendChild\(sheet\);/);
  assert.match(sheet, /renderCustomizerLoading\(\);/);
});

test('foreground capture drives the signed-in event path and records layout geometry', () => {
  assert.match(capture, /where-on-earth-account-v1/);
  assert.match(capture, /account-open-profile/);
  assert.match(capture, /account-customize/);
  assert.match(capture, /layoutStable/);
  assert.match(capture, /page\.on\('pageerror'/);
});
