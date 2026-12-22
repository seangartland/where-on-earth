import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { postcardStats, postcardStatsFor, wholePercent } from '../src/postcard-stats.js';

function envWith(rows) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE canonical_daily_rounds (account_id TEXT, daily_date TEXT, slot INTEGER, location_id TEXT, distance_km REAL)');
  const insert = db.prepare('INSERT INTO canonical_daily_rounds VALUES (?, ?, ?, ?, ?)');
  rows.forEach(([account, loc, km], i) => insert.run(account, `d${i}`, i % 5, loc, km));
  return { DB: { prepare: (sql) => ({ all: async () => ({ results: db.prepare(sql).all() }) }) } };
}
const players = (n, loc, km) => Array.from({ length: n }, (_, i) => [`${loc}-p${i}`, loc, km(i)]);

test('floor: 49 could-have-earned shows nothing, 50 shows', async () => {
  const at49 = await postcardStats(envWith(players(49, 'a', (i) => (i === 0 ? 1 : 9000))));
  assert.equal(at49.a, undefined);
  const at50 = await postcardStats(envWith(players(50, 'a', (i) => (i === 0 ? 1 : 9000))));
  assert.equal(at50.a.percent, '2%');
});

test('no stats until at least one player has earned it', async () => {
  assert.deepEqual(await postcardStats(envWith(players(80, 'a', () => 500))), {});
  assert.equal(postcardStatsFor(80, 0, 0, 0), null);
});

test('tier split uses displayed rounded distance and adds to the overall percent', async () => {
  const kms = [5.4, 5.5, 25.4, 25.5, 150.4, 150.5];
  const rows = [...kms.map((km, i) => [`e${i}`, 'a', km]), ...players(44, 'a', () => 4000)];
  const out = await postcardStats(envWith(rows));
  assert.deepEqual(out.a.tiers, { pinpoint: '2%', bullseye: '4%', near: '4%' });
  assert.equal(out.a.percent, '10%');
});

test('each account counts once per card at its best guess', async () => {
  const rows = [['x', 'a', 3000], ['x', 'a', 2], ['x', 'a', 4000], ...players(49, 'a', () => 9000)];
  const out = await postcardStats(envWith(rows));
  assert.equal(out.a.tiers.pinpoint, '2%');
});

test('whole percent rounding and <1%', () => {
  assert.equal(wholePercent(1, 3), '33%');
  assert.equal(wholePercent(2, 3), '67%');
  assert.equal(wholePercent(1, 100), '1%');
  assert.equal(wholePercent(1, 101), '<1%');
  assert.equal(wholePercent(0, 100), '0%');
  assert.equal(postcardStatsFor(500, 1, 0, 0).percent, '<1%');
});
