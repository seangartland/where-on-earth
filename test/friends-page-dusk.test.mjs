import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = new URL('https://game.local/?accounts=1');
const { addFriendModalHtml, friendsBodyHtml, friendsPageModel, reusableInviteLink } = await import('../src/social/friends-page.js');
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const friend = (id) => ({ friendId: id, displayName: id.toUpperCase(), level: 3, loadout: { cardId: 'true-navy' } });
const FIVE = ['a', 'b', 'c', 'd', 'e'].map(friend);

test('pin UI exists only above 5 friends, and the top group fills in pin order', () => {
  assert.equal(friendsPageModel(FIVE, ['c', 'a']).pinUi, false);
  const fiveBody = friendsBodyHtml({ friends: FIVE, me: { displayName: 'Sean' }, topFriendIds: ['c', 'a'] });
  assert.doesNotMatch(fiveBody, /Top friends|Other friends|data-pin-ui/);

  const six = [...FIVE, friend('f')];
  const model = friendsPageModel(six, ['c', 'a']);
  assert.equal(model.pinUi, true);
  assert.deepEqual(model.top.map((entry) => entry.friendId), ['c', 'a']);
  assert.deepEqual(model.others.map((entry) => entry.friendId), ['b', 'd', 'e', 'f']);
  const sixBody = friendsBodyHtml({ friends: six, me: { displayName: 'Sean' }, topFriendIds: ['c', 'a'] });
  assert.match(sixBody, /Top friends/);
  assert.match(sixBody, /2 of 5/);
  assert.match(sixBody, /Other friends/);
  assert.match(sixBody, /data-pin-ui="on"/);
});

test('at exactly 5 friends there are no pin controls and no groups', () => {
  const body = friendsBodyHtml({ friends: FIVE, me: { displayName: 'Sean' }, topFriendIds: ['a', 'b', 'c', 'd', 'e'] });
  assert.doesNotMatch(body, /Top friends|Other friends|data-pin-ui/);
});

test('at 5 of 5 the group states the swap rule', () => {
  const six = [...FIVE, friend('f')];
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const model = friendsPageModel(six, ids);
  assert.equal(model.atLimit, true);
  assert.match(friendsBodyHtml({ friends: six, me: { displayName: 'Sean' }, topFriendIds: ids }), /5 of 5, unpin one to swap/);
});

test('zero friends is one placeholder row and one invite, with count and share toggle hidden', () => {
  const body = friendsBodyHtml({ friends: [], me: { displayName: 'Sean', sharePins: true }, topFriendIds: [] });
  assert.match(body, /friends-empty-state/);
  assert.match(body, /Your first travel companion/);
  assert.match(body, /No friends yet\. Invite someone to compare Daily pins\./);
  assert.equal((body.match(/<button[^>]*>Invite a friend<\/button>/g) || []).length, 1);
  assert.doesNotMatch(body, /traveler-section-head/);
  assert.doesNotMatch(body, /account-share-input/);
  assert.doesNotMatch(body, /friends-invite-bar/);
});

test('one to five friends keeps the plain list, a quiet share row and the sticky invite bar', () => {
  const body = friendsBodyHtml({ friends: [friend('a'), friend('b')], me: { displayName: 'Sean' }, topFriendIds: [] });
  assert.match(body, /traveler-section-head/);
  assert.match(body, /friends-quiet-row/);
  assert.match(body, /friends-invite-bar/);
  assert.match(body, /Invite a friend/);
});

test('the Add friends sheet: named shows the as-line, share primary, link and copy, one small print', () => {
  const named = addFriendModalHtml({ displayName: 'Sean' });
  assert.match(named, /Friends will see you as <strong>Sean<\/strong>\./);
  assert.match(named, /class="primary account-invite"/);
  assert.match(named, /Share invite link/);
  assert.match(named, /account-invite-copy/);
  assert.match(named, /account-invite-link-input/);
  assert.doesNotMatch(named, /account-name-form/);
  assert.doesNotMatch(named, /Links work once and expire in 7 days/);
  assert.equal((named.match(/account-small-print/g) || []).length, 1);
});

test('the Add friends sheet: first run asks once with one save-and-share primary', () => {
  const first = addFriendModalHtml({ displayName: '' });
  assert.match(first, /account-name-form/);
  assert.match(first, /id="account-friend-name"/);
  assert.match(first, /Save and share invite/);
  assert.doesNotMatch(first, /Friends will see you as/);
  assert.doesNotMatch(first, /Share invite link/);
});

test('a personal invite link is reused for the same account until it is explicitly reset', () => {
  const now = 1_000_000_000_000;
  const cached = { accountKey: 'a1', url: 'https://x/friend-invite/t', createdAt: now - 1000 };
  assert.equal(reusableInviteLink(cached, 'a1', now), cached);
  assert.equal(reusableInviteLink(cached, 'a2', now), null);
  assert.equal(reusableInviteLink(cached, 'a1', now + 7 * 24 * 60 * 60 * 1000), cached);
});

test('the personal invite sheet offers reset and never calls the one-use invite endpoint', () => {
  const page = read('../src/social/friends-page.js');
  assert.match(addFriendModalHtml({ displayName: 'Sean' }), /account-invite-reset/);
  assert.match(page, /getPersonalInvite\(\)/);
  assert.match(page, /resetPersonalInvite\(\)/);
  assert.match(page, /Your old link will stop working everywhere/);
  assert.doesNotMatch(page, /createInvite\(\)/);
});

test('the pin chip in Pin mode carries the friend seal ink', () => {
  const pinMode = read('../src/modes/daily-friends.js');
  assert.match(pinMode, /friendDrawInkColor\(row\)/);
  assert.match(pinMode, /friend-chip-seal/);
  const css = read('../src/styles/game.css');
  assert.match(css, /\.friend-chip-seal \{[^}]*background: var\(--ink/);
});

test('seals on the light paper ride inside an ink ring', () => {
  const css = read('../src/styles/game.css');
  assert.match(css, /\.friend-profile-sheet \.profile-loader-seal \.paper-atlas-avatar \{ outline: var\(--mail-ring\)/);
  assert.match(css, /\.customize-seal-preview \.paper-atlas-avatar \{ border-radius: 50%; outline: var\(--mail-ring\)/);
});
