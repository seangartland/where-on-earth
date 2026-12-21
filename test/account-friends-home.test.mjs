import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const main = read('../src/main.js');
const sheet = read('../src/account/sheet.js');
const passport = read('../src/meta/passport.js');
const friendsPage = read('../src/social/friends-page.js');
const friendProfile = read('../src/social/friend-profile.js');
const identity = read('../src/account/identity.js');

test('the home settings menu has one Account & settings action and no Friends action', () => {
  const settingsMarkup = main.slice(main.indexOf('settingsScreen.innerHTML'), main.indexOf('document.getElementById(\'game\').appendChild(settingsScreen)'));
  assert.equal((settingsMarkup.match(/class="settings-account"/g) || []).length, 1);
  assert.match(settingsMarkup, /<strong>Account &amp; settings<\/strong>/);
  assert.doesNotMatch(settingsMarkup, /settings-friends|Invite friends and compare Daily pins/);
  assert.doesNotMatch(main, /friendsAction|settings-friends-action/);
});

test('the account sheet exposes no friends, profile, or customize views', () => {
  assert.doesNotMatch(sheet, /dataset\.view = 'friends'|dataset\.view = 'profile'|dataset\.view = 'customize'/);
  assert.doesNotMatch(sheet, /account-open-profile|account-add-friends|account-friends-title|openFriendsSheet|openCustomizerSheet|openTravelerProfile/);
  assert.doesNotMatch(sheet, /state === 'invite'|state === 'invite-name'|state === 'invite-invalid'/);
  assert.match(sheet, /state === 'signed-in'[\s\S]*?Account &amp; settings[\s\S]*?account-signout/);
});

test('the friend row and identity card are one shared definition', () => {
  assert.match(identity, /export function friendRowHtml\(friend\)/);
  assert.match(identity, /export function mountFriendRow\(item, friend, \{ onOpen \} = \{\}\)/);
  assert.match(identity, /export function identityCardHtml\(profile/);
  assert.match(identity, /export function mountIdentityCard\(card, profile/);
  assert.equal((passport.match(/friend-page-row traveler-card/g) || []).length, 0, 'Passport keeps no private friend-row markup');
  assert.equal((passport.match(/\$\{identityCardHtml\(/g) || []).length, 1, 'Passport has one identity-card call');
});

test('top friends use one pin toggle on the Sketch sheet and Passport Friends', () => {
  const toggle = read('../src/account/friend-pin.js');
  const drawSheet = read('../src/modes/daily-draw-friends.js');
  assert.match(drawSheet, /import \{ createFriendPinToggle \} from '\.\.\/account\/friend-pin\.js';/);
  assert.match(identity, /import \{ createFriendPinToggle \} from '\.\/friend-pin\.js';/);
  assert.match(drawSheet, /createFriendPinToggle\(row\.friendId, \{ onChange: \(\) => \{ if \(!destroyed\) paintAll\(\); \} \}\)/);
  assert.match(identity, /createFriendPinToggle\(friend\.friendId\)/);
  assert.match(identity, /class="friend-pin-slot"/);
  assert.match(toggle, /export function createFriendPinToggle\(friendId, \{ onChange = \(\) => \{\} \} = \{\}\)/);
  assert.match(toggle, /if \(!isSignedIn\(\)\) return null;/);
  assert.match(toggle, /cachedTopFriendIds\(\)/);
  assert.match(toggle, /saveTopFriends\(/);
});

test('Passport Friends opens the shared friend profile and Remove friend lives there', () => {
  assert.match(friendsPage, /import \{ openFriendProfile \} from '\.\/friend-profile\.js';/);
  assert.match(friendsPage, /mountFriendRow\(item, friend, \{ onOpen: openFriendProfile \}\)/);
  assert.match(friendProfile, /account-remove-friend/);
  assert.match(friendProfile, /\/v1\/friends\/remove/);
});

test('a friends intent that signs in returns to Passport Friends, an account intent to the sheet', () => {
  assert.match(sheet, /export async function openAccountSheet\(trigger, \{ intent = 'account' \} = \{\}\)/);
  assert.match(sheet, /if \(signInIntent === 'friends'\) \{\s*closeAccountSheet\(\);\s*window\.dispatchEvent\(new CustomEvent\('woe-open-passport-friends'\)\);/);
  assert.match(passport, /window\.addEventListener\('woe-open-passport-friends', \(\) => openPassportFriends\(\)\)/);
  assert.match(passport, /export function openPassportFriends\(\) \{\s*openPassport\(\);\s*openPassportPage\('friends'\);/);
  // The invite deep link: signed in lands on Passport Friends, signed out gates through sign-in first.
  assert.match(main, /if \(window\.getPendingFriendToken\?\.\(\)\) \{\s*if \(isSignedIn\(\)\) openPassportFriends\(\);\s*else \{[\s\S]*?openAccountSheet\(null, \{ intent: 'friends' \}\)/);
  // A Google return with no friend intent lands back on the sheet's account view.
  assert.match(sheet, /if \(signInIntent === 'friends'\) returnUrl\.searchParams\.set\('return', 'friends'\);/);
  assert.match(main, /returnedFromAuth && authIntent === 'friends'[\s\S]*?openPassportFriends\(\);/);
  assert.match(main, /\} else if \(returnedFromAuth\) \{[\s\S]*?await openAccountSheet\(\)\.catch\(\(\) => \{\}\);/);
});

test('the signed-out friends gate explains why an account is needed, without changing other sign-in copy', () => {
  assert.match(sheet, /signInIntent === 'friends'\s*\? 'Friends need an account\.'\s*:\s*'Keep your passport and scores safe across your devices\.'/);
  assert.match(sheet, /const inviteCopy = pendingFriendToken\(\)[\s\S]*?signInIntent === 'friends'/);
});

test('the Add friends modal asks for a name only when the profile has none', async () => {
  globalThis.location = new URL('https://game.local/?accounts=1');
  const { addFriendModalHtml } = await import('../src/social/friends-page.js');
  const withName = addFriendModalHtml({ displayName: 'Sean' });
  assert.doesNotMatch(withName, /account-name-form/);
  assert.doesNotMatch(withName, /account-friend-name/);
  assert.match(withName, /class="primary account-invite"/);
  const withoutName = addFriendModalHtml({ displayName: '' });
  assert.match(withoutName, /class="account-name-form"/);
  assert.match(withoutName, /id="account-friend-name"/);
});

test('friends entry points elsewhere all route to the one friends home', () => {
  assert.match(friendsPage, /export async function openFriendsHome\(\)/);
  assert.match(friendsPage, /openAccountSheet\(null, \{ intent: 'friends' \}\)[\s\S]*?window\.dispatchEvent\(new CustomEvent\('woe-open-passport-friends'\)\)/);
  for (const path of ['../src/modes/daily-game.js', '../src/modes/daily-friends.js', '../src/modes/daily-draw.js']) {
    assert.match(read(path), /social\/friends-page\.js/, path);
  }
});
