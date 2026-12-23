import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { search: '' };
const { createDrawFriendSelection, drawFriendRows, drawFriendStripState, drawFriendSummaryRows, drawFriendSummaryState, shouldInviteDrawFriends } = await import('../src/modes/daily-draw-friends.js');

test('Sketch friend chips sort score descending, then completion time stably', () => {
  const friends = [
    { friendId: 'late', completedAt: 30, rounds: [{ slot: 2, total: 700 }] },
    { friendId: 'high', completedAt: 40, rounds: [{ slot: 2, total: 900 }] },
    { friendId: 'early', completedAt: 10, rounds: [{ slot: 2, total: 700 }] },
    { friendId: 'same-time-a', completedAt: 20, rounds: [{ slot: 2, total: 700 }] },
    { friendId: 'same-time-b', completedAt: 20, rounds: [{ slot: 2, total: 700 }] },
  ];
  assert.deepEqual(drawFriendRows(friends, 2).map((friend) => friend.friendId), ['high', 'early', 'same-time-a', 'same-time-b', 'late']);
});

test('Sketch friend selection swaps once and returns to the player', () => {
  const selection = createDrawFriendSelection();
  assert.equal(selection.selectedFriendId, null);
  assert.equal(selection.select('ana'), 'ana');
  assert.equal(selection.selectedFriendId, 'ana');
  assert.equal(selection.select('ana'), null);
  assert.equal(selection.select('ben'), 'ben');
  assert.equal(selection.select(null), null);
});

test('Sketch friend strip has the quiet empty state when no friend completed the round', () => {
  assert.deepEqual(drawFriendStripState([], 0), { kind: 'empty', rows: [] });
  assert.equal(drawFriendStripState([{ friendId: 'partial', rounds: [{ slot: 1, total: 800 }] }], 0).kind, 'empty');
});

test('Sketch results list shows only friends who played', () => {
  const friends = [
    { friendId: 'ana', displayName: 'Ana', played: true, total: 4200, rounds: [] },
    { friendId: 'ben', displayName: 'Ben', played: false, total: 0, rounds: [] },
  ];
  assert.deepEqual(drawFriendSummaryRows(friends).map((friend) => friend.friendId), ['ana']);
});

test('Sketch results list shows the empty line when no friend played', () => {
  const friends = [{ friendId: 'ben', displayName: 'Ben', played: false, total: 0, rounds: [] }];
  assert.deepEqual(drawFriendSummaryRows(friends), []);
  assert.deepEqual(drawFriendSummaryState(friends), { kind: 'empty', rows: [] });
  assert.deepEqual(drawFriendStripState(friends, 0), { kind: 'empty', rows: [] });
  assert.equal(shouldInviteDrawFriends(friends), false);
  assert.equal(shouldInviteDrawFriends([]), true);
});

// Lane 3 wires the chip strip to GET /v1/daily/draw/friends through
// fetchDailyDrawFriends (src/modes/daily-draw.js). This proves the chip
// module can actually consume that endpoint's shape end to end: an array of
// { friendId, displayName, seal, completedAt, total, rounds: [{ slot, total }] }.
test('the chip strip consumes the shape GET /v1/daily/draw/friends returns', async () => {
  globalThis.localStorage = {
    getItem: (key) => key === 'where-on-earth-account-v1'
      ? JSON.stringify({ sessionToken: 'tok', expiresAt: Date.now() + 60_000 })
      : null,
  };
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        date: '2026-12-06',
        friends: [{
          friendId: 'ana', displayName: 'Ana', seal: { disc: 'navy', initials: 'A' },
          completedAt: 42, total: 4200,
          rounds: [{ slot: 0, total: 900 }, { slot: 1, total: 800 }],
        }],
      }),
    };
  };
  const { fetchDailyDrawFriends } = await import('../src/modes/daily-draw.js');
  const friends = await fetchDailyDrawFriends('2026-12-06');
  assert.match(requests[0], /\/v1\/daily\/draw\/friends\?date=2026-12-06$/);
  assert.deepEqual(drawFriendRows(friends, 1).map((row) => ({ friendId: row.friendId, score: row.score })), [
    { friendId: 'ana', score: 800 },
  ]);
  assert.deepEqual(drawFriendStripState(friends, 5), { kind: 'empty', rows: [] });
});

// Thadd played round 1 but not all five: the worker lists him played:false with
// the rounds saved so far. The round strip must show him; the summary must not rank him.
test('a mid-day friend (played:false) shows on the round strip for a round they played, not in the summary', () => {
  const thadd = { friendId: 't', displayName: 'Thadd', played: false, completedAt: null, total: 600, rounds: [{ slot: 0, targetId: 'mali-empire', total: 600 }] };
  assert.deepEqual(drawFriendRows([thadd], 0, 'mali-empire').map((row) => row.friendId), ['t']);
  assert.equal(drawFriendStripState([thadd], 0, 'mali-empire').kind, 'chips');
  assert.equal(drawFriendStripState([thadd], 1, 'paris').kind, 'empty');
  assert.equal(drawFriendSummaryState([thadd]).kind, 'empty');
});
