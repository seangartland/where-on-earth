// Friends across the dateline: the day-level spoiler rule lives on the server.
// A friend's result for date D comes back only when the viewer has a finished
// result for D, so a client cannot pull a date ahead of the viewer by asking.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { handleFriends } from '../src/friends.js';
import { dailyManifest } from '../src/daily.js';

class D1Statement {
  constructor(database, sql, values = []) {
    this.database = database;
    this.sql = sql;
    this.values = values;
  }

  bind(...values) { return new D1Statement(this.database, this.sql, values); }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) } };
  }
}

class LocalD1 {
  constructor() {
    this.database = new DatabaseSync(':memory:');
    this.database.exec('PRAGMA foreign_keys = ON');
  }

  prepare(sql) { return new D1Statement(this.database, sql); }
  async exec(sql) { this.database.exec(sql); }
  async batch(statements) {
    this.database.exec('BEGIN');
    try {
      const results = [];
      for (const statement of statements) results.push(statement.run());
      this.database.exec('COMMIT');
      return results;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }
}

const auth = {
  api: { getSession: async ({ headers }) => {
    const id = headers.get('x-test-user');
    return id ? { user: { id } } : null;
  } },
};

async function fixture() {
  const DB = new LocalD1();
  for (const name of ['0001_init.sql', '0002_auth_exchange.sql', '0003_friends.sql', '0004_daily_trust.sql', '0005_traveler_progression.sql', '0006_achievement_community.sql', '0007_progression_integrity.sql', '0008_referral_credits.sql', '0010_draw_ink.sql', '0011_daily_draw_sessions.sql', '0012_flagship_config.sql', '0013_place_bests_and_draw_retention.sql', '0014_daily_draw_canonical_days.sql', '0015_top_friends.sql', '0016_personal_invites.sql', '0017_daily_pin_canonical_days.sql', '0018_unique_handles.sql']) {
    await DB.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  return { DB };
}

async function addUser(env, id) {
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO "user"
    (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)`)
    .bind(id, id, `${id}@example.test`, now, now).run();
}

async function call(env, id, method, path, input) {
  if (method === 'POST' && path === '/v1/daily/draw/session' && input?.date && Array.isArray(input.targetIds)) {
    await env.DB.prepare(`INSERT OR IGNORE INTO daily_draw_canonical_days (local_date, target_ids, created_at)
      VALUES (?, ?, ?)`).bind(input.date, JSON.stringify(input.targetIds), Date.now()).run();
  }
  const headers = new Headers();
  if (id) headers.set('x-test-user', id);
  if (input !== undefined) headers.set('content-type', 'application/json');
  const request = new Request(`https://worker.test${path}`, {
    method, headers, body: method === 'GET' || input === undefined ? undefined : JSON.stringify(input),
  });
  const response = await handleFriends(request, env, auth);
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}

const post = (env, id, path, input = {}) => call(env, id, 'POST', path, input);
const get = (env, id, path) => call(env, id, 'GET', path);

async function setup(ids) {
  const env = await fixture();
  for (const id of ids) {
    await addUser(env, id);
    await post(env, id, '/v1/friends/profile', { displayName: id.toUpperCase() });
  }
  return env;
}

async function befriend(env, inviter, invitee) {
  const created = await post(env, inviter, '/v1/friends/invites');
  const accepted = await post(env, invitee, '/v1/friends/invites/accept', { token: created.body.token });
  assert.equal(accepted.status, 200);
}

function dateOffset(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function guess(date, slot, locationId, lat, lng) {
  return { date, slot, locationId, guess: { lat, lng }, distanceKm: 0, score: 1000, deviceId: 'dev_test' };
}

async function completeDaily(env, id, date) {
  const ids = (await dailyManifest(env, date)).map((entry) => entry.location_id);
  for (let slot = 0; slot < 5; slot += 1) {
    const result = await post(env, id, '/v1/daily/guesses', guess(date, slot, ids[slot], 0, 0));
    assert.equal(result.status, 200);
  }
}

async function playDrawRounds(env, id, date, slots) {
  const targetIds = ['london', 'paris', 'rome', 'berlin-germany', 'tokyo-japan'];
  for (const [slot, total] of slots) {
    const result = await post(env, id, '/v1/daily/draw/session', {
      date, seedVersion: 1, targetIds,
      rounds: [{ slot, points: [[1, 2]], location: total, shape: 0, size: 0, total }],
    });
    assert.equal(result.status, 200);
  }
}

const dayOf = async (env, id, date) => (await get(env, id, `/v1/daily/friends?date=${date}&scope=day`)).body.day;

test('Pin day scope returns a friend result for a date only after the viewer finished that date', async () => {
  const env = await setup(['a', 'b', 'c']);
  await befriend(env, 'a', 'b');
  await befriend(env, 'a', 'c');
  const yesterday = dateOffset(-1);
  await completeDaily(env, 'b', yesterday);
  assert.deepEqual(await dayOf(env, 'a', yesterday), { date: yesterday, finished: false, you: null, friends: [] });
  // Partly played is not finished.
  const ids = (await dailyManifest(env, yesterday)).map((entry) => entry.location_id);
  await post(env, 'a', '/v1/daily/guesses', guess(yesterday, 0, ids[0], 0, 0));
  assert.equal((await dayOf(env, 'a', yesterday)).finished, false);
  // Finishing unlocks the date, for the friends who finished it.
  await completeDaily(env, 'a', yesterday);
  const after = await dayOf(env, 'a', yesterday);
  assert.equal(after.finished, true);
  // The server scores the guesses itself; both players guessed the same spots.
  assert.ok(after.you.total > 0);
  assert.deepEqual(after.friends.map((friend) => [friend.friendId, friend.displayName, friend.total]), [['b', 'B', after.you.total]]);
});

test('Pin day scope never returns a date the viewer has not finished, even when a friend is ahead', async () => {
  const env = await setup(['a', 'b']);
  await befriend(env, 'a', 'b');
  const today = dateOffset(0);
  const yesterday = dateOffset(-1);
  // b is a day ahead: finished both dates. a finished only yesterday.
  await completeDaily(env, 'b', yesterday);
  await completeDaily(env, 'b', today);
  await completeDaily(env, 'a', yesterday);
  const ahead = await dayOf(env, 'a', today);
  assert.equal(ahead.finished, false);
  assert.deepEqual(ahead.friends, []);
  assert.deepEqual((await get(env, 'a', `/v1/daily/friends?date=${today}`)).body.locations, {});
  assert.equal((await dayOf(env, 'a', yesterday)).friends.length, 1);
});

test('Pin day scope honours the sharing switch on both sides and ignores non-friends', async () => {
  const env = await setup(['a', 'b', 'c']);
  await befriend(env, 'a', 'b');
  const date = dateOffset(-1);
  for (const id of ['a', 'b', 'c']) await completeDaily(env, id, date);
  const listed = async () => (await dayOf(env, 'a', date)).friends.map((friend) => friend.friendId);
  assert.deepEqual(await listed(), ['b']);
  await post(env, 'b', '/v1/friends/profile', { sharePins: false });
  assert.deepEqual(await listed(), []);
  await post(env, 'b', '/v1/friends/profile', { sharePins: true });
  await post(env, 'a', '/v1/friends/profile', { sharePins: false });
  assert.deepEqual(await listed(), []);
});

test('Pin default route is unchanged: the round-by-round reveal still works mid-game', async () => {
  const env = await setup(['a', 'b']);
  await befriend(env, 'a', 'b');
  const today = dateOffset(0);
  await completeDaily(env, 'b', today);
  const ids = (await dailyManifest(env, today)).map((entry) => entry.location_id);
  await post(env, 'a', '/v1/daily/guesses', guess(today, 0, ids[0], 1, 1));
  const body = (await get(env, 'a', `/v1/daily/friends?date=${today}`)).body;
  assert.deepEqual(Object.keys(body.locations), [ids[0]]);
  assert.equal(body.locations[ids[0]].friends[0].friendId, 'b');
});

test('Sketch friends need the viewer to have played the date, and day scope needs a completed session', async () => {
  const env = await setup(['a', 'b', 'c']);
  await befriend(env, 'a', 'b');
  await befriend(env, 'a', 'c');
  const date = dateOffset(-1);
  await playDrawRounds(env, 'b', date, [[0, 100], [1, 100], [2, 100], [3, 100], [4, 100]]);
  await playDrawRounds(env, 'c', date, [[0, 100], [1, 100]]);
  // No session of the viewer's own: nothing, under either scope.
  assert.deepEqual((await get(env, 'a', `/v1/daily/draw/friends?date=${date}`)).body, { date, friends: [] });
  assert.deepEqual((await get(env, 'a', `/v1/daily/draw/friends?date=${date}&scope=day`)).body, { date, finished: false, you: null, friends: [] });
  // One saved round opens the reveal strip but not the whole-day totals.
  await playDrawRounds(env, 'a', date, [[0, 80]]);
  assert.equal((await get(env, 'a', `/v1/daily/draw/friends?date=${date}`)).body.friends.length, 2);
  assert.deepEqual((await get(env, 'a', `/v1/daily/draw/friends?date=${date}&scope=day`)).body.friends, []);
  // A completed session opens the day; only completed friends are listed.
  await playDrawRounds(env, 'a', date, [[1, 80], [2, 80], [3, 80], [4, 80]]);
  const day = (await get(env, 'a', `/v1/daily/draw/friends?date=${date}&scope=day`)).body;
  assert.equal(day.finished, true);
  assert.equal(day.you.total, 400);
  assert.deepEqual(day.friends.map((friend) => [friend.friendId, friend.total]), [['b', 500]]);
});
