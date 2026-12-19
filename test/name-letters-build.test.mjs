import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const customize = readFileSync(new URL('../src/account/customize.js', import.meta.url), 'utf8');
const friends = readFileSync(new URL('../src/social/friends-page.js', import.meta.url), 'utf8');

test('Customize expands its existing strip into the name and badge-letter editor', () => {
  assert.match(customize, /customize-name-edit">Edit/);
  assert.match(customize, /Display name<input class="customize-display-name" maxlength="20"/);
  assert.match(customize, /Badge letters<input class="customize-badge-letters" maxlength="2"/);
  assert.match(customize, /customize-name-save">Save/);
  assert.match(customize, /customize-name-cancel">Cancel/);
  assert.match(customize, /customize-name-cancel'\)\.addEventListener\('click', redraw\)/);
});

test('letters repaint the strip seal and blank letters remain name-derived', () => {
  assert.match(customize, /lettersInput\.addEventListener\('input', paintPreview\)/);
  assert.match(customize, /initials: letters \|\| null/);
  assert.match(customize, /draft\.initials = initials \|\| null/);
});

test('identity save uses the established loadout, cache, and session-change flow', () => {
  assert.match(customize, /authedApi\('\/v1\/progression\/loadout'/);
  assert.match(customize, /await updateProfile\(\{ displayName \}\)/);
  assert.match(customize, /applyOwnLoadout\(savedLoadout, profile\.displayName\)/);
  assert.match(customize, /new CustomEvent\('account-session-change'\)/);
});

test('first-name forms tell players they can change their name later', () => {
  assert.doesNotMatch(friends, /We only ask once\./);
  assert.match(friends, /You can change it later in Customize\./);
});
