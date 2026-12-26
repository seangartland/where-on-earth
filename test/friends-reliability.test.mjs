import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function response(status, data) {
  return { status, ok: status >= 200 && status < 300, json: async () => data };
}

globalThis.location = new URL('https://game.local/?accounts=1');
globalThis.window = new EventTarget();
globalThis.CustomEvent = class CustomEvent extends Event {
  constructor(type, options) { super(type); this.detail = options?.detail; }
};
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, String(value)); },
  removeItem: (key) => { store.delete(key); },
};
localStorage.setItem('where-on-earth-account-v1', JSON.stringify({
  accountId: 'acc-rel', sessionToken: 'session-token', expiresAt: Date.now() + 60_000, deviceId: 'dev_1234567890abcdef',
}));

const { fetchFriendPins, cachedFriendPins } = await import('../src/account/friends.js');

const good = { date: '2026-12-01', locations: { loc1: { friends: [{ friendId: 'f1' }] } } };
const newer = { date: '2026-12-01', locations: { loc1: { friends: [{ friendId: 'f1' }, { friendId: 'f2' }] } } };

test('fetchFriendPins returns null when nothing is cached and the request fails', async () => {
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await fetchFriendPins('2026-12-01'), null);
});

test('a successful fetch fills the cache and replaces it on the next success', async () => {
  globalThis.fetch = async () => response(200, good);
  assert.equal(await fetchFriendPins('2026-12-01'), good);
  assert.equal(cachedFriendPins('2026-12-01'), good);
  globalThis.fetch = async () => response(200, newer);
  assert.equal(await fetchFriendPins('2026-12-01'), newer);
  assert.equal(cachedFriendPins('2026-12-01'), newer);
});

test('a thrown request returns the cached payload for that date', async () => {
  globalThis.fetch = async () => { throw new Error('timeout'); };
  assert.equal(await fetchFriendPins('2026-12-01'), newer);
});

test('a server error returns the cached payload, and other dates stay null', async () => {
  globalThis.fetch = async () => response(500, { error: 'boom' });
  assert.equal(await fetchFriendPins('2026-12-01'), newer);
  assert.equal(await fetchFriendPins('2026-12-02'), null);
});

const game = readFileSync(new URL('../src/modes/daily-game.js', import.meta.url), 'utf8');
const friends = readFileSync(new URL('../src/modes/daily-friends.js', import.meta.url), 'utf8');

test('syncFriendsToday paints the cache first and only revalidates: no blind 1.5 s retry', () => {
  const fn = game.match(/async function syncFriendsToday\(total, epoch = resultsEpoch\) \{[\s\S]*?\n}\n/)?.[0] || '';
  assert.ok(fn);
  assert.ok(fn.indexOf('paint(cachedFriendPins(date))') > -1 && fn.indexOf('paint(cachedFriendPins(date))') < fn.indexOf('await fetchFriendPins(date)'), 'the cache paints before the fetch is awaited');
  assert.doesNotMatch(fn, /setTimeout\(resolve, 1500\)/);
});

test('the restoring reveal adopts late data whenever the view is current', () => {
  const start = friends.indexOf('export function beginFriendReveal');
  const body = friends.slice(start, friends.indexOf('function settleReveal'));
  assert.match(body, /fetchFriendPins\(date\)\.then\(\(\) => \{[\s\S]*?if \(v === view && adopt\(v\)\) render\(v\);/);
  assert.doesNotMatch(body, /SLOW_MS/, 'the restoring path no longer checks SLOW_MS');
});

test('the live daily-friend-pins handler keeps its SLOW_MS guard', () => {
  assert.match(friends, /if \(performance\.now\(\) - v\.startedAt > SLOW_MS\) return;/);
});

test('returning to the foreground refetches on the results card and the recap', () => {
  assert.match(game, /addEventListener\('visibilitychange'[\s\S]*?refreshResultsInPlace\(\)/);
  assert.match(game, /function refreshResultsInPlace\(\) \{[\s\S]*?state\.gameMode !== 'results'[\s\S]*?syncFriendsToday\(/);
  assert.match(friends, /addEventListener\('visibilitychange'[\s\S]*?v\.mode !== 'recap'[\s\S]*?fetchFriendPins\(date\)[\s\S]*?adopt\(v\)\) render\(v\)/);
});
