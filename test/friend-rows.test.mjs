import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };

const { formatKm } = await import('../src/core/format.js');
const { distanceKm } = await import('../src/core/math.js');
const { distanceScore, scoreGuess, scoringDistanceKm } = await import('../src/game/scoring.js');
const { setExtentData } = await import('../src/game/extents.js');
const { friendRows, friendTotals, rankLeaderboard, friendInitial, chipText, popoverText, stripChips, sameGuess } = await import('../src/game/friend-rows.js');

const load = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}`, import.meta.url), 'utf8'));
const extents = load('extents.json');
setExtentData(extents);
const salta = { id: 'salta-ar', lat: -24.7821, lng: -65.4232 };

const friends = [
  { friendId: 'u_far', displayName: 'Bea', guess: { lat: 40.4, lng: -3.7 }, submittedAt: 3 },
  { friendId: 'u_ana', displayName: 'Ana', guess: { lat: -24.1, lng: -64.9 }, submittedAt: 1 },
  { friendId: 'u_mid', displayName: 'Cal', guess: { lat: -34.6, lng: -58.4 }, submittedAt: 2 },
  { friendId: 'u_jo', displayName: 'jo', guess: { lat: -12.0, lng: -77.0 }, submittedAt: 4 },
  { friendId: 'u_eve', displayName: 'Eve', guess: { lat: 51.5, lng: -0.1 }, submittedAt: 5 },
];

test('a friend pin shows the recomputed distance, formatted like the local reveal', () => {
  for (const row of friendRows(friends, salta)) {
    const kmExact = scoringDistanceKm(row.guess, salta);
    assert.equal(row.kmExact, kmExact);
    assert.equal(row.distance, formatKm(Math.round(kmExact)));
  }
});

test('the recompute honours extents, the same scoring the player gets', () => {
  const reef = { id: 'great-barrier-reef', kind: 'extent', lat: -18.3, lng: 147.7 };
  const guess = { lat: -27.47, lng: 153.03 };
  const [row] = friendRows([{ friendId: 'u', displayName: 'Ana', guess }], reef);
  assert.equal(row.kmExact, scoringDistanceKm(guess, reef));
  assert.ok(row.kmExact < distanceKm(guess, reef)); // nearest reef edge, not the centre
});

test('chips sort by recomputed distance, nearest first', () => {
  const rows = friendRows(friends, salta);
  const km = rows.map((row) => row.kmExact);
  assert.deepEqual(km, [...km].sort((a, b) => a - b));
  assert.equal(rows[0].friendId, 'u_ana');
  assert.equal(rows.at(-1).friendId, 'u_eve');
});

test('sorting ignores server order and any server-sent distance or score', () => {
  const lying = friends.map((friend, i) => ({ ...friend, distanceKm: i, score: 1000 - i }));
  const rows = friendRows(lying, salta);
  assert.deepEqual(rows.map((row) => row.friendId), friendRows(friends, salta).map((row) => row.friendId));
  for (const row of rows) {
    assert.equal(row.score, scoreGuess(scoringDistanceKm(row.guess, salta)));
  }
});

test('the popover score is scoreGuess of the recomputed distance', () => {
  for (const row of friendRows(friends, salta)) {
    const score = scoreGuess(scoringDistanceKm(row.guess, salta));
    assert.equal(row.score, score);
    assert.equal(popoverText(row), `${row.name} · ${formatKm(Math.round(row.kmExact))} · ${score.toLocaleString()}`);
  }
});

test('the popover score carries a thousands separator', () => {
  const text = popoverText({ name: 'Ana', handle: '', distance: '21 km', score: 1000 });
  assert.equal(text, `Ana · 21 km · ${(1000).toLocaleString()}`);
  assert.match(popoverText({ name: 'Ana', handle: '', distance: '21 km', score: 4999 }), /· 4\D?999$/);
  assert.match(popoverText({ name: 'Ana', handle: '', distance: '21 km', score: 950 }), /· 950$/);
});

test('a friend at pinpoint range scores 1000, matching the player', () => {
  // ~5 km north of the answer: the raw curve rounds to 999, but the pinpoint
  // award gives the same 1000 the player would get.
  const guess = { lat: salta.lat + 5 / 111.32, lng: salta.lng };
  const [row] = friendRows([{ friendId: 'u_near', displayName: 'Ana', guess }], salta);
  assert.ok(row.kmExact > 0 && row.kmExact < 25);
  assert.equal(Math.round(distanceScore(row.kmExact)), 999);
  assert.equal(scoreGuess(row.kmExact), 1000);
  assert.equal(row.score, 1000);
});

test('friend scores follow the date gate: a bullseye-range guess scores 1000 before 2026-12-30 and the curve from it', () => {
  // ~20 km north of the answer: inside the bullseye, outside the pinpoint.
  const guess = { lat: salta.lat + 20 / 111.32, lng: salta.lng };
  const friend = [{ friendId: 'u_mid', displayName: 'Ana', guess }];
  const [before] = friendRows(friend, salta, '2026-12-29');
  const [after] = friendRows(friend, salta, '2026-12-30');
  assert.equal(before.bullseye, true);
  assert.equal(before.score, 1000);
  assert.equal(after.bullseye, true); // the bullseye construct is unchanged
  assert.equal(after.score, Math.round(distanceScore(after.kmExact)));
  assert.ok(after.score < 1000);
});

test('the strip shows three chips then +N, and expands in place', () => {
  const rows = friendRows(friends, salta);
  const collapsed = stripChips(rows);
  assert.equal(collapsed.chips.length, 3);
  assert.equal(collapsed.more, 2);
  const expanded = stripChips(rows, true);
  assert.equal(expanded.chips.length, 5);
  assert.equal(expanded.more, 0);
  assert.deepEqual(stripChips(rows.slice(0, 3)), { chips: rows.slice(0, 3), more: 0 });
  assert.equal(chipText(rows[0]), `Ana ${rows[0].distance}`);
});

test('badges use an upper-case initial; malformed guesses are skipped', () => {
  assert.equal(friendInitial('jo'), 'J');
  assert.equal(friendInitial(''), '?');
  const rows = friendRows([...friends, { friendId: 'u_bad', displayName: 'Bad', guess: { lat: null, lng: 1 } }], salta);
  assert.equal(rows.length, friends.length);
  assert.equal(rows.find((row) => row.friendId === 'u_jo').initial, 'J');
});

test('friend pin rows retain an optional seal for the globe badge', () => {
  const seal = { disc: 'forest', initials: 'AB' };
  const [row] = friendRows([{ friendId: 'u', displayName: 'Ana', guess: { lat: -24.1, lng: -64.9 }, seal }], salta);
  assert.equal(row.seal, seal);
});

test('the other-device check compares at the stored 4 decimal places', () => {
  assert.equal(sameGuess({ lat: -24.81, lng: -65.41 }, { lat: -24.810001, lng: -65.409999 }), true);
  assert.equal(sameGuess({ lat: -24.81, lng: -65.41 }, { lat: -24.9, lng: -65.41 }), false);
  assert.equal(sameGuess(null, { lat: 0, lng: 0 }), false);
});

test('friendTotals sums each friend across rounds and ranks best first', () => {
  const pins = { locations: {
    'salta-ar': { friends },
    'other-pl': { friends: [
      { friendId: 'u_ana', displayName: 'Ana', guess: { lat: 10, lng: 10 } },
      { friendId: 'u_bea2', displayName: 'Bea', guess: { lat: 10.2, lng: 10.1 } },
    ] },
  } };
  const rounds = [
    { locationId: 'salta-ar', answer: salta },
    { locationId: 'other-pl', answer: { id: 'other-pl', lat: 10.1, lng: 10.05 } },
  ];
  const totals = friendTotals(pins, rounds);
  assert.equal(totals[0].friendId, 'u_ana'); // nearest in round 1 and near in round 2
  assert.equal(totals.find((t) => t.friendId === 'u_ana').rounds, 2);
  assert.equal(totals.find((t) => t.friendId === 'u_far').rounds, 1);
  for (let i = 1; i < totals.length; i++) assert.ok(totals[i - 1].total >= totals[i].total);
  assert.deepEqual(friendTotals(null, rounds), []);
  assert.deepEqual(friendTotals(pins, []), []);
});

test('rankLeaderboard ranks the player by total, not pinned first', () => {
  const totals = [
    { friendId: 'u_a', name: 'Ana', initial: 'A', total: 4200 },
    { friendId: 'u_b', name: 'Bea', initial: 'B', total: 3100 },
    { friendId: 'u_c', name: 'Cid', initial: 'C', total: 900 },
  ];
  const board = rankLeaderboard(2500, totals);
  assert.deepEqual(board.map((r) => [r.rank, r.name]), [[1, 'Ana'], [2, 'Bea'], [3, 'You'], [4, 'Cid']]);
  assert.equal(board[2].you, true);
});

test('rankLeaderboard shares the better rank on ties', () => {
  const totals = [
    { friendId: 'u_a', name: 'Ana', initial: 'A', total: 3000 },
    { friendId: 'u_b', name: 'Bea', initial: 'B', total: 2000 },
    { friendId: 'u_c', name: 'Cid', initial: 'C', total: 1000 },
  ];
  const board = rankLeaderboard(3000, totals);
  assert.deepEqual(board.map((r) => r.rank), [1, 1, 3, 4]);
});

test('rankLeaderboard puts the player first only when they actually won', () => {
  const totals = [{ friendId: 'u_a', name: 'Ana', initial: 'A', total: 100 }];
  const board = rankLeaderboard(5000, totals);
  assert.equal(board[0].you, true);
  assert.equal(board[0].rank, 1);
  assert.deepEqual(rankLeaderboard(700, []).map((r) => [r.rank, r.name]), [[1, 'You']]);
});
