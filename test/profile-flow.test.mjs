import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sheet = readFileSync(new URL('../src/account/sheet.js', import.meta.url), 'utf8');
const friendProfile = readFileSync(new URL('../src/social/friend-profile.js', import.meta.url), 'utf8');
const friendsPage = readFileSync(new URL('../src/social/friends-page.js', import.meta.url), 'utf8');
const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

test('the account sheet no longer owns profile, friends, or customize views', () => {
  assert.doesNotMatch(sheet, /openTravelerProfile|openProfileSheet|friendsSectionHtml|openFriendsSheet|renderCustomizer|account-open-profile|account-friends/);
});

test('the shared friend profile opens by friend id, closes back, and owns Remove friend', () => {
  assert.match(friendProfile, /export async function openFriendProfile\(friendId, trigger\)/);
  assert.match(friendProfile, /accountApi\(`\/v1\/progression\/friend\?\$\{new URLSearchParams\(\{ friendId \}\)\}`/);
  assert.match(friendProfile, /export function closeFriendProfile\(\)/);
  assert.match(friendProfile, /account-remove-friend/);
  assert.match(friendProfile, /'\/v1\/friends\/remove'/);
  assert.match(friendProfile, /window\.dispatchEvent\(new CustomEvent\('friends-list-change'\)\)/);
});

test('Passport Friends rows open the shared friend profile', () => {
  assert.match(friendsPage, /import \{ openFriendProfile \} from '\.\/friend-profile\.js';/);
  assert.match(friendsPage, /mountFriendRow\(item, friend, \{ onOpen: openFriendProfile \}\)/);
  assert.match(passport, /renderFriendsPage\(box, \{ edge: ppEls\.edgeFriends \}\)/);
});

test('the home profile entry routes to the Passport, never a sheet profile', () => {
  assert.doesNotMatch(main, /openProfileSheet/);
  assert.match(main, /openPassport/);
});
