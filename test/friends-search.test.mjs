import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = new URL('https://game.local/?accounts=1');
globalThis.window = globalThis.window || new EventTarget();
globalThis.CustomEvent = globalThis.CustomEvent || class CustomEvent extends Event {
  constructor(type, options) { super(type); this.detail = options?.detail; }
};

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const search = await import('../src/social/friend-search.js');
const { HANDLE_PATTERN: WORKER_PATTERN } = await import('../account-worker/src/handle-rules.js');
const { addFriendModalHtml, friendsBodyHtml } = await import('../src/social/friends-page.js');

const NOW = Date.UTC(2027, 0, 20, 12);
const DAY = 24 * 60 * 60 * 1000;
const friend = (id) => ({ friendId: id, displayName: id.toUpperCase(), level: 3, loadout: { cardId: 'true-navy' } });
const seal = { disc: 'green', initials: 'AN' };
const entry = (over = {}) => ({ requestId: 'r1', displayName: 'Ana', handle: 'ana', seal, sentAt: NOW - 3 * DAY, ...over });
const EMPTY_REQUESTS = { incoming: [], outgoing: [], accepted: [], unseen: 0 };

// 32 --------------------------------------------------------------------

test('the client format check accepts and rejects exactly what HANDLE_PATTERN does', () => {
  assert.equal(search.HANDLE_PATTERN.source, WORKER_PATTERN.source);
  const samples = ['sean', 'se_an', 'sea0n', 'ab', 'abc', '9sean', '_sean', 'se an', 'sean!', 'séan', 'a'.repeat(20), 'a'.repeat(21), 'Sean', '', 'a__b', 'sean_'];
  for (const sample of samples) {
    const typed = search.canonicalTyped(sample);
    assert.equal(search.formatProblem(typed) === null, WORKER_PATTERN.test(typed), JSON.stringify(sample));
  }
  assert.equal(search.formatProblem(''), 'Type a handle first.');
  assert.equal(search.formatProblem('se an'), 'Handles are 3 to 20 letters, numbers or _, starting with a letter.');
});

test('typed input is trimmed, lowercased and loses its leading @', () => {
  for (const typed of ['@Sean', '@@sean', '  SEAN  ', 'sean']) assert.equal(search.canonicalTyped(typed), 'sean');
  assert.equal(search.canonicalTyped('se_an'), 'se_an');
});

test('a rejected format never reaches the network: the check precedes lookupFriend', () => {
  const page = read('../src/social/friends-page.js');
  const run = page.slice(page.indexOf('async function runSearch'), page.indexOf('function outgoingFor'));
  assert.ok(run.indexOf('formatProblem(typed)') > -1);
  assert.ok(run.indexOf('formatProblem(typed)') < run.indexOf('lookupFriend('));
  assert.match(run, /if \(problem\) \{[\s\S]*?return;\s*\}/);
  // Submits on Find or Enter only: no input-event search.
  assert.doesNotMatch(page, /fs-input'\)\?\.addEventListener\('input', \(\) => \{[^}]*runSearch/);
});

test('the field has the fixed @ prefix, label, helper attributes and no live search', () => {
  const html = search.searchHtml({ hasFriends: true });
  assert.match(html, /Find a friend by handle/);
  assert.match(html, /placeholder="their handle"/);
  assert.match(html, /class="fs-at" aria-hidden="true">@</);
  for (const attr of ['autocapitalize="none"', 'autocorrect="off"', 'spellcheck="false"', 'autocomplete="off"', 'enterkeyhint="search"', 'maxlength="24"']) assert.ok(html.includes(attr), attr);
  assert.match(html, /<form class="fs-form" novalidate>/);
  assert.match(html, /aria-live="polite"/);
  assert.doesNotMatch(html, /Have a friend's handle/);
  assert.match(search.searchHtml({ hasFriends: false }), /Have a friend&#39;s handle\? Find them here\./);
});

// 33 --------------------------------------------------------------------

test('every result state renders its exact copy', () => {
  const base = { displayName: 'Ana', handle: 'ana', seal };
  const view = (relation, extra = {}, options) => search.resultView({ ...base, relation, ...extra }, 'ana', options);

  const none = view('none', { target: 't' });
  assert.equal(none.action.text, 'Add friend');
  assert.equal(view('none', { target: 't' }, { sent: true }).label, 'Request sent');
  assert.equal(view('none', { target: 't' }, { sent: true }).line, 'Request sent. Ana can accept it from their Friends page.');

  assert.equal(search.notFoundLine('sen'), 'No player with @sen. Check the spelling, or send an invite link instead.');
  assert.equal(search.resultView(null, 'sen').line, search.notFoundLine('sen'));

  assert.equal(view('self').label, "That's you");
  assert.equal(view('self').action, undefined);

  const friendView = view('friend', { friendId: 'f' });
  assert.equal(friendView.label, 'Already friends');
  assert.equal(friendView.action.text, 'View profile');

  const out = view('outgoing');
  assert.equal(out.label, 'Request sent');
  assert.equal(out.action.text, 'Cancel request');
  assert.equal(out.line, 'Waiting for Ana to accept.');

  const incoming = view('incoming', { target: 't' });
  assert.equal(incoming.action.text, 'Accept');
  assert.equal(incoming.line, 'Ana sent you a friend request.');

  const retryAt = Date.UTC(2027, 1, 14, 12);
  assert.equal(view('cooldown', { retryAt }).line, 'You can send Ana another request on 14 February.');
  assert.equal(view('cooldown', { retryAt }).action, undefined);
  assert.equal(view('outgoing_cap').line, 'You have 20 requests waiting. Cancel one under Sent to send another.');
  assert.equal(view('friend_cap').line, 'You have 50 friends, the most allowed. Remove one to add someone new.');

  assert.match(search.rateLimitedLine(Date.UTC(2027, 0, 20, 15, 5)), /^Too many searches for now\. Try again after .*\d:05.*\.$/);
  assert.equal(search.COPY.failure, "Couldn't search right now. Try again.");
  assert.equal(search.COPY.expired, 'That result expired. Search again to send your request.');
});

test('the not-found line echoes the canonicalized input', () => {
  assert.equal(search.notFoundLine(search.canonicalTyped('@@Nobody ')), 'No player with @nobody. Check the spelling, or send an invite link instead.');
});

test('actions and outcomes carry their copy', () => {
  assert.equal(search.acceptedLine('Ana'), 'You and Ana are now friends.');
  assert.equal(search.declinedLine('Ana'), "Request declined. Ana won't be told.");
  assert.equal(search.friendLimitLine('Ana'), 'You or Ana already has 50 friends.');
  assert.equal(search.COPY.gone, 'This request is no longer available.');
  assert.equal(search.COPY.cancelled, 'Request cancelled.');
  const sentAt = Date.UTC(2027, 0, 1, 12);
  assert.equal(search.cancelConfirm('Ben', search.cooldownUntil(sentAt)), "Cancel your request to Ben? You won't be able to send Ben another request until 2 March.");
  assert.equal(search.toggleHelp({ handle: 'sean', requestsOpen: true }), 'Anyone with your handle @sean can find you and send a request.');
  assert.equal(search.toggleHelp({ handle: 'sean', requestsOpen: false }), "Search won't find you. Only your invite link adds friends.");
  assert.deepEqual(search.acceptedNotes([entry({ displayName: 'Cy', handle: 'cy' })]), ['Cy (@cy) accepted your friend request.']);
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ displayName: id, handle: `${id}${id}${id}` }));
  const notes = search.acceptedNotes(five);
  assert.equal(notes.length, 4);
  assert.equal(notes[3], 'and 2 more.');
});

test('the seal disc and name render with the found row, never the account', () => {
  const html = search.resultRowHtml(search.resultView({ displayName: 'Ana', handle: 'ana', seal, relation: 'none', target: 'secret-target' }, 'ana'));
  assert.match(html, /<strong>Ana<\/strong>/);
  assert.match(html, /@ana/);
  assert.match(html, /data-fs-action="add"/);
  assert.doesNotMatch(html, /secret-target/);
});

// 34 --------------------------------------------------------------------

test('request and Sent rows always include @handle; a row with no handle is not rendered', () => {
  const incoming = search.requestsSectionHtml([entry(), entry({ requestId: 'r2', handle: '', displayName: 'Ghost' })], NOW);
  assert.match(incoming, /@ana, sent 3 days ago/);
  assert.doesNotMatch(incoming, /Ghost/);
  assert.match(incoming, /Friend requests/);
  assert.match(incoming, /They found you by your handle\. They won't be told if you decline\./);
  const sent = search.sentSectionHtml([entry({ displayName: 'Ben', handle: 'ben' }), entry({ requestId: 'r3', handle: undefined })], NOW);
  assert.match(sent, /@ben, sent 3 days ago/);
  assert.match(sent, />Waiting</);
  assert.doesNotMatch(sent, /declined|expired/i);
  assert.equal(search.requestsSectionHtml([], NOW), '');
  assert.equal(search.sentSectionHtml([entry({ handle: '' })], NOW), '');
  assert.equal(search.sentAgo(NOW, NOW), 'sent today');
  assert.equal(search.sentAgo(NOW - DAY, NOW), 'sent yesterday');
  assert.equal(search.sentAgo(NOW - 5 * DAY, NOW), 'sent 5 days ago');
});

test('section order: requests, search, list, Sent, quiet rows, invite bar', () => {
  const html = friendsBodyHtml({
    friends: [friend('a')], me: { displayName: 'Sean', handle: 'sean', requestsOpen: true }, topFriendIds: [],
    requests: { ...EMPTY_REQUESTS, incoming: [entry()], outgoing: [entry({ requestId: 'r9', displayName: 'Ben', handle: 'ben' })] }, now: NOW,
  });
  const at = (needle) => html.indexOf(needle);
  const order = ['friend-requests', 'friend-search', 'friends-list-zone', 'friend-sent', 'account-share-input', 'account-requests-input', 'friends-invite-bar'].map(at);
  assert.ok(order.every((index) => index > -1), JSON.stringify(order));
  assert.deepEqual(order, [...order].sort((x, y) => x - y));
  assert.match(html, /Friend requests by handle/);
  assert.match(html, /Anyone with your handle @sean can find you and send a request\./);
});

// 35 --------------------------------------------------------------------

test('a payload without requests renders tonight\'s page exactly', () => {
  const friends = [friend('a'), friend('b')];
  const me = { displayName: 'Sean', sharePins: true };
  const actual = friendsBodyHtml({ friends, me, topFriendIds: [] });
  assert.doesNotMatch(actual, /friend-search|friend-requests|friend-sent|account-requests-input|Find a friend/);
  const expected = `<section class="traveler-friends pp-friends"><div class="friends-list-zone"><div class="traveler-section-head"><h3>Friends</h3><span>2</span></div><ul class="friends-page-list">${friends.map((entry2) => `<li class="friend-page-item" data-friend-id="${entry2.friendId}"><div class="friend-page-row traveler-card" data-card="true-navy"><button class="friend-page-open" type="button"><span class="friend-page-seal"></span><span class="traveler-identity"><strong class="pp-friend-name"></strong><span class="pp-friend-title"></span></span><b>Level 3</b></button><span class="friend-pin-slot"></span></div></li>`).join('')}</ul></div><label class="friends-quiet-row"><span>Share my Daily pins</span><input class="account-share-input" type="checkbox" checked><span class="account-toggle" aria-hidden="true"></span></label><div class="friends-invite-bar"><button class="primary account-add-friend" type="button">Invite a friend</button></div>${addFriendModalHtml(me)}</section>`;
  assert.equal(actual, expected);
  assert.equal(friendsBodyHtml({ friends, me, requests: undefined }), actual);
  assert.equal(search.hasRequestFields({ friends: [] }), false);
  assert.equal(search.hasRequestFields({ requests: EMPTY_REQUESTS }), true);
});

test('with request fields and no friends the search shows its helper and the page keeps its empty state', () => {
  const html = friendsBodyHtml({ friends: [], me: { displayName: 'Sean' }, requests: EMPTY_REQUESTS });
  assert.match(html, /Your first travel companion/);
  assert.match(html, /Have a friend&#39;s handle\? Find them here\./);
  assert.doesNotMatch(html, /friend-sent|friend-requests"/);
});

test('the invite sheet small print says "through your link"', () => {
  assert.match(addFriendModalHtml({ displayName: 'Sean' }), /Earn 25 XP when a friend joins through your link and finishes their first Daily, up to 5 friends\./);
});

// 36 --------------------------------------------------------------------

test('the badge is a number with an aria-label, caps at 9+ and hides at 0', () => {
  assert.equal(search.badgeHtml(0), '');
  assert.equal(search.badgeHtml(-2), '');
  assert.equal(search.badgeHtml(undefined), '');
  assert.match(search.badgeHtml(1), /aria-label="1 new on Friends"[^>]*>1</);
  assert.match(search.badgeHtml(3), /aria-label="3 new on Friends"[^>]*>3</);
  assert.match(search.badgeHtml(9), />9</);
  assert.match(search.badgeHtml(12), /aria-label="12 new on Friends"[^>]*>9\+</);
  assert.equal(search.badgeText(10), '9+');
});

test('the badge paints on the Passport Friends edge, the Home card and the pack Passport button', () => {
  const passport = read('../src/meta/passport.js');
  assert.match(passport, /data-pp="edge-friends-badge"/);
  assert.match(passport, /data-passport="requests-badge"/);
  assert.match(passport, /friend-requests-unseen/);
  assert.match(read('../src/modes/pack.js'), /pack-passport-badge/);
  assert.match(read('../src/social/friends-page.js'), /markRequestsSeen\(\)/);
});

test('the unseen store announces changes, zeroes on seen, and 404 from an old worker reads as zero', async () => {
  const session = { sessionToken: 'tok', expiresAt: Date.now() + 60_000, deviceId: 'dev_1234567890abcdef' };
  globalThis.localStorage = { getItem: (key) => (key === 'where-on-earth-account-v1' ? JSON.stringify(session) : null) };
  const data = await import('../src/account/friends.js');
  const seen = [];
  window.addEventListener('friend-requests-unseen', (event) => seen.push(event.detail.count));
  data.setUnseenRequests(3);
  data.setUnseenRequests(3);
  assert.equal(data.unseenRequestCount(), 3);
  globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => ({}) });
  await data.markRequestsSeen();
  assert.equal(data.unseenRequestCount(), 0);
  assert.deepEqual(seen, [3, 0]);
  globalThis.fetch = async () => ({ status: 404, ok: false, json: async () => ({ code: 'NOT_FOUND' }) });
  data.setUnseenRequests(2);
  assert.equal(await data.refreshRequestsSummary({ force: true }), 0);
  globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => ({ unseen: 4 }) });
  assert.equal(await data.refreshRequestsSummary({ force: true }), 4);
});

// 37 --------------------------------------------------------------------

test('exactly one primary button outside the transient invite prompt and the invite sheet', () => {
  const html = friendsBodyHtml({
    friends: [friend('a')], me: { displayName: 'Sean', handle: 'sean' },
    requests: { ...EMPTY_REQUESTS, incoming: [entry()], outgoing: [entry({ requestId: 'r9', displayName: 'Ben', handle: 'ben' })] }, now: NOW,
  });
  const outsideSheet = html.slice(0, html.indexOf('<div class="account-modal account-add-friend-modal"'));
  assert.equal((outsideSheet.match(/class="[^"]*\bprimary\b/g) || []).length, 1);
  assert.match(outsideSheet, /class="primary account-add-friend"/);
  const row = search.resultRowHtml(search.resultView({ displayName: 'Ana', handle: 'ana', seal, relation: 'none', target: 't' }, 'ana'));
  assert.doesNotMatch(row, /\bprimary\b/);
  assert.doesNotMatch(search.searchHtml({}), /\bprimary\b/);
});

// 38 --------------------------------------------------------------------

test('the result slot keeps one row of height once a search has run', () => {
  assert.doesNotMatch(search.searchHtml({ searched: false }), /fs-result has-result/);
  assert.match(search.searchHtml({ searched: true }), /fs-result has-result/);
  const css = read('../src/styles/game.css');
  assert.match(css, /\.pp-friends \.fs-result\.has-result \{[^}]*min-height: 6\d?px/);
  const page = read('../src/social/friends-page.js');
  assert.match(page, /slot\.classList\.toggle\('has-result', search\.searched\)/);
});

test('Find keeps its width and ignores taps while a lookup runs', () => {
  const page = read('../src/social/friends-page.js');
  assert.match(page, /if \(search\.busy\) return;/);
  assert.match(page, /button\.disabled = active;/);
  assert.match(read('../src/styles/game.css'), /\.fs-find\.is-busy \{[^}]*color: transparent/);
});

test('the privacy row is a quiet row beside Share my Daily pins, on by default', () => {
  const on = search.requestsRowHtml({ handle: 'sean' });
  assert.match(on, /friends-quiet-row/);
  assert.match(on, /Friend requests by handle/);
  assert.match(on, /checked/);
  assert.doesNotMatch(search.requestsRowHtml({ requestsOpen: false, handle: 'sean' }), /checked/);
  assert.match(search.requestsRowHtml({ requestsOpen: false }), /Search won&#39;t find you\. Only your invite link adds friends\./);
});
