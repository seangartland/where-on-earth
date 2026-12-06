import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { search: '' };
const { createDrawFriendSelection, drawFriendRows, drawFriendStripState } = await import('../src/modes/daily-draw-friends.js');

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
