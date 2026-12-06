import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sheet = readFileSync(new URL('../src/account/sheet.js', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

test('home profile entry opens a neutral profile sheet directly', () => {
  assert.match(sheet, /function ensureSheet\(\)/);
  assert.match(sheet, /function renderProfileLoading\(\)[\s\S]*?profile-loader[\s\S]*?Loading profile…[\s\S]*?renderAvatar\(\{\}, 84\)/);
  assert.match(sheet, /export async function openTravelerProfile\(friendId = ''\) \{\s*if \(!friendId\) \{[\s\S]*?closeAccountSheet\(\);[\s\S]*?dispatchEvent\(new CustomEvent\('woe-open-passport'\)\)/);
  assert.match(sheet, /renderProfileLoading\(\);[\s\S]*?friendApi\(`\/v1\/progression\/friend\?/);
  assert.match(sheet, /export async function openProfileSheet\(trigger\)[\s\S]*?await openTravelerProfile\(\);/);
  assert.doesNotMatch(sheet, /<p class="account-copy" aria-live="polite">Loading profile…<\/p>/);
  assert.match(main, /const \{ openProfileSheet \} = await import\('\.\/account\/sheet\.js'\);[\s\S]*?await openProfileSheet\(trigger\);/);
  assert.doesNotMatch(main, /async openTravelerProfile\(trigger\)[\s\S]*?openAccountSheet\(trigger\)/);
});

test('friend profile back returns to the Passport when it is open beneath, else the account view', () => {
  assert.match(sheet, /const passportScreen = document\.querySelector\('\.passport-screen'\);\s*if \(passportScreen && !passportScreen\.hidden\) closeAccountSheet\(\);\s*else render\('signed-in', readAccountSession\(\) \|\| \{\}\);/);
});

test('own profile requests route to the Passport, never a sheet profile view', () => {
  assert.match(sheet, /export async function openProfileSheet\(trigger\)[\s\S]*?await openTravelerProfile\(\);/);
  assert.doesNotMatch(sheet, /traveler-profile own/);
});

test('the sheet friends view carries the list and puts Add friends behind a modal', () => {
  assert.doesNotMatch(sheet, /account-open-friends/);
  assert.doesNotMatch(sheet, /function renderFriendsPage\(\)/);
  assert.doesNotMatch(sheet, /friends-add\b/);
  assert.match(sheet, /function friendsSectionHtml\(\)[\s\S]*?traveler-friends[\s\S]*?friends-page-list[\s\S]*?account-add-friend[\s\S]*?account-add-friend-modal[\s\S]*?account-invite\b/);
  assert.match(sheet, /function openAddFriendsModal\(\)[\s\S]*?modal\.hidden = false/);
  assert.match(sheet, /function closeAddFriendsModal\(\)[\s\S]*?modal\.hidden = true/);
  assert.match(sheet, /mountFriendSeals\(\);\s*bind\(readAccountSession\(\) \|\| \{\}\);/);
  assert.match(sheet, /openFriendsSheet\(trigger\)[\s\S]*?friendsState = await friendApi\('\/v1\/friends'\)/);
});
