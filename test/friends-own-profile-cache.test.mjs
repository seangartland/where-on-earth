import test from 'node:test';
import assert from 'node:assert/strict';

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
  sessionToken: 'session-token', expiresAt: Date.now() + 60_000, deviceId: 'dev_1234567890abcdef',
}));

const { DRAW_INK_KEY } = await import('../src/game/draw-ink.js');
const { progression, cachedOwnProfile, applyOwnLoadout } = await import('../src/account/friends.js');

test('the own-profile cache is empty before any fetch, then progression() stores the profile', async () => {
  assert.equal(cachedOwnProfile(), null);
  const fetched = {
    displayName: 'Sean',
    level: 4,
    loadout: { avatar: { disc: 'blue', initials: 'S' }, titleId: 'traveler', cardId: 'true-navy', outlineId: '' },
  };
  globalThis.fetch = async () => response(200, fetched);
  assert.equal(await progression(), fetched);
  assert.equal(cachedOwnProfile(), fetched);
  assert.deepEqual(JSON.parse(localStorage.getItem(DRAW_INK_KEY)), { disc: 'blue', initials: 'S' });
});

test('applyOwnLoadout updates the cached loadout and the draw ink, leaving the rest of the profile', async () => {
  globalThis.fetch = async () => response(200, {
    displayName: 'Sean',
    level: 4,
    loadout: { avatar: { disc: 'blue', initials: 'S' }, titleId: 'traveler', cardId: 'true-navy', outlineId: '' },
  });
  await progression();
  const updated = applyOwnLoadout({ avatar: { disc: 'gold', initials: 'SE' }, titleId: 'globetrotter', cardId: 'worldly', outlineId: 'ring:gold' }, 'Sean');
  assert.equal(updated, cachedOwnProfile());
  assert.deepEqual(cachedOwnProfile().loadout, {
    avatar: { disc: 'gold', initials: 'SE' }, titleId: 'globetrotter', cardId: 'worldly', outlineId: 'ring:gold',
  });
  assert.equal(cachedOwnProfile().level, 4);
  assert.equal(cachedOwnProfile().displayName, 'Sean');
  assert.deepEqual(JSON.parse(localStorage.getItem(DRAW_INK_KEY)), { disc: 'gold', initials: 'SE' });
});

test('top friends share one cache from the friends payload and a write keeps the server answer', async () => {
  localStorage.setItem('where-on-earth-account-v1', JSON.stringify({
    accountId: 'acc-pins', sessionToken: 'session-token', expiresAt: Date.now() + 60_000, deviceId: 'dev_1234567890abcdef',
  }));
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
    return String(url).endsWith('/v1/friends')
      ? response(200, { me: { displayName: 'Sean', sharePins: true, topFriendIds: ['b', 'a'] }, friends: [] })
      : response(200, { me: { displayName: 'Sean', sharePins: true, topFriendIds: ['b'] } });
  };
  const { cachedTopFriendIds, loadTopFriends, saveTopFriends } = await import('../src/account/friends.js');
  assert.deepEqual(cachedTopFriendIds(), [], 'nothing cached for this account yet');
  assert.deepEqual(await loadTopFriends(), ['b', 'a']);
  assert.deepEqual(cachedTopFriendIds(), ['b', 'a'], 'pin order is kept');
  await loadTopFriends();
  assert.equal(requests.filter((request) => request.url.endsWith('/v1/friends')).length, 1, 'the second read reuses the one cache');
  assert.deepEqual(await saveTopFriends(['b']), ['b']);
  assert.deepEqual(requests.at(-1), {
    url: 'https://api.where-on.earth/v1/friends/profile', method: 'POST', body: { topFriendIds: ['b'] },
  });
  assert.deepEqual(cachedTopFriendIds(), ['b'], 'the cache follows the server answer, never a local guess');
});
