import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { canonicalPinIds, dailyManifest, dealPinIds } from '../src/daily.js';
import { getCanonicalPinTargets } from '../src/friends.js';

class D1Statement {
  constructor(database, sql, values = []) { this.database = database; this.sql = sql; this.values = values; }
  bind(...values) { return new D1Statement(this.database, this.sql, values); }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() { const result = this.database.prepare(this.sql).run(...this.values); return { meta: { changes: Number(result.changes) } }; }
}
class LocalD1 {
  constructor() { this.database = new DatabaseSync(':memory:'); this.database.exec('PRAGMA foreign_keys = ON'); }
  prepare(sql) { return new D1Statement(this.database, sql); }
  exec(sql) { this.database.exec(sql); }
}

function fixture() {
  const DB = new LocalD1();
  for (const name of ['0001_init.sql', '0003_friends.sql', '0004_daily_trust.sql', '0017_daily_pin_canonical_days.sql']) {
    DB.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  return { DB };
}

const dateOffset = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const rows = (env) => env.DB.prepare('SELECT local_date, location_ids FROM daily_pin_canonical_days ORDER BY local_date').all().results;
// A date far enough ahead that no seed row exists, dealt with an explicit clock.
const future = (n) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
const noonOf = (date) => Date.parse(`${date}T12:00:00Z`);

test('the seed rows are the 73 dates production served plus the 39 old-deal dates through 2027-01-31, each five distinct pool ids', () => {
  const env = fixture();
  const seeded = rows(env);
  assert.equal(seeded.length, 112);
  assert.equal(seeded[0].local_date, '2026-10-12');
  assert.equal(seeded[72].local_date, '2026-12-23');
  assert.equal(seeded.at(-1).local_date, '2027-01-31');
  const pool = new Set(env.DB.prepare('SELECT location_id FROM daily_locations').all().results.map((row) => row.location_id));
  seeded.forEach((row, index) => {
    assert.equal(row.local_date, new Date(Date.UTC(2026, 9, 12 + index)).toISOString().slice(0, 10), 'dates are contiguous');
    const ids = JSON.parse(row.location_ids);
    assert.equal(new Set(ids).size, 5, row.local_date);
    for (const id of ids) assert.ok(pool.has(id), `${row.local_date} ${id}`);
  });
});

test('re-running the migration does not touch a stored day', () => {
  const env = fixture();
  env.DB.prepare("UPDATE daily_pin_canonical_days SET location_ids = '[\"x\"]' WHERE local_date = '2026-10-12'").run();
  env.DB.exec(readFileSync(new URL('../migrations/0017_daily_pin_canonical_days.sql', import.meta.url), 'utf8'));
  assert.equal(rows(env)[0].location_ids, '["x"]');
});

test('the server deals a new date once and every later read returns the same five', async () => {
  const env = fixture();
  const date = future(5);
  const now = noonOf(date);
  const first = await canonicalPinIds(env, date, now);
  assert.equal(first.length, 5);
  assert.equal(new Set(first).size, 5);
  assert.deepEqual(await canonicalPinIds(env, date, now), first);
  assert.deepEqual(await canonicalPinIds(env, date, now + 3600000), first);
  assert.equal(rows(env).filter((row) => row.local_date === date).length, 1);
});

test('a dealt day is stable across a pool change, a reorder, and a later clock', async () => {
  const env = fixture();
  const date = future(9);
  const now = noonOf(date);
  const dealt = await canonicalPinIds(env, date, now);
  const dealtCountries = new Map(env.DB.prepare('SELECT location_id, country FROM daily_locations').all().results.map((row) => [row.location_id, row.country]));
  // Pool edit: drop 100 other rows, re-country others, and reshuffle pool_index.
  env.DB.exec(`UPDATE daily_locations SET pool_index = pool_index + 100000`);
  env.DB.exec(`UPDATE daily_locations SET pool_index = 800 - (pool_index - 100000)`);
  const others = env.DB.prepare(`SELECT location_id FROM daily_locations WHERE location_id NOT IN (${dealt.map(() => '?').join(',')}) LIMIT 100`).bind(...dealt).all().results;
  for (const { location_id } of others) env.DB.prepare('DELETE FROM daily_locations WHERE location_id = ?').bind(location_id).run();
  env.DB.exec("UPDATE daily_locations SET country = 'Changed' WHERE location_id NOT IN ('" + dealt.join("','") + "')");
  assert.deepEqual(await canonicalPinIds(env, date, now), dealt);
  assert.deepEqual(await canonicalPinIds(env, date, now + 5 * 86400000), dealt, 'still the same when it is a past date');
  assert.deepEqual((await dailyManifest(env, date)).map((entry) => entry.location_id), dealt);
  assert.ok(dealtCountries.size > 700);
});

test('a seeded past date keeps its exact ids no matter what the pool becomes', async () => {
  const env = fixture();
  const seeded = JSON.parse(rows(env).find((row) => row.local_date === '2026-12-22').location_ids);
  env.DB.exec('DELETE FROM daily_locations WHERE pool_index % 2 = 0');
  assert.deepEqual(await canonicalPinIds(env, '2026-12-22', noonOf('2026-12-22')), seeded);
  assert.deepEqual(await canonicalPinIds(env, '2026-12-22', noonOf('2027-06-01')), seeded);
});

test('a past date with no stored row is not dealt', async () => {
  const env = fixture();
  assert.equal(await canonicalPinIds(env, '2026-10-05', noonOf('2026-12-22')), null);
  assert.equal(rows(env).some((row) => row.local_date === '2026-10-05'), false);
  assert.deepEqual(await dailyManifest(env, '2026-10-05'), []);
});

test('successive days never repeat a location inside the 29-day window, first day after the seed included', async () => {
  const env = fixture();
  const days = [];
  for (let n = 0; n < 40; n += 1) {
    const date = new Date(Date.UTC(2026, 11, 24 + n)).toISOString().slice(0, 10);
    days.push({ date, ids: await canonicalPinIds(env, date, noonOf(date)) });
  }
  const all = rows(env).map((row) => JSON.parse(row.location_ids));
  for (let index = 73; index < all.length; index += 1) {
    const recent = new Set(all.slice(Math.max(0, index - 29), index).flat());
    for (const id of all[index]) assert.equal(recent.has(id), false, `${id} repeats on row ${index}`);
  }
  assert.equal(days.length, 40);
});

test('dealPinIds is a pure function of date, pool and recent ids', () => {
  const pool = Array.from({ length: 60 }, (_, index) => ({ location_id: `p${index}`, country: `c${index % 20}` }));
  const a = dealPinIds('2027-02-03', pool, new Set(['p1', 'p2']));
  assert.deepEqual(dealPinIds('2027-02-03', pool, new Set(['p1', 'p2'])), a);
  assert.equal(a.includes('p1') || a.includes('p2'), false);
  assert.equal(new Set(a.map((id) => pool.find((item) => item.location_id === id).country)).size, 5);
});

test('GET /v1/daily/pin/canonical is public, deals once, hides coordinates, and rejects bad dates', async () => {
  const env = fixture();
  const ask = (date) => getCanonicalPinTargets(new Request(`https://worker.test/v1/daily/pin/canonical?date=${date}`), env);
  const today = dateOffset(0);
  const a = await ask(today);
  const b = await ask(today);
  assert.equal(a.status, 200);
  const first = await a.json();
  assert.deepEqual(await b.json(), first);
  assert.equal(first.date, today);
  assert.equal(first.locationIds.length, 5);
  assert.deepEqual(Object.keys(first).sort(), ['date', 'locationIds']);
  assert.equal((await ask('nope')).status, 400);
  assert.equal((await ask(dateOffset(30))).status, 400);
  env.DB.prepare('DELETE FROM daily_pin_canonical_days WHERE local_date = ?').bind(dateOffset(-1)).run();
  assert.equal((await ask(dateOffset(-1))).status, 404);
  assert.equal(rows(env).some((row) => row.local_date === dateOffset(-1)), false);
});
