import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { handleFriends } from '../src/friends.js';
import { pruneFriendRequests } from '../src/friend-requests.js';
import { lookupByHandle } from '../src/handles.js';
import { dailyManifest } from '../src/daily.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

class D1Statement {
  constructor(database, sql, values = [], log = null) {
    this.database = database; this.sql = sql; this.values = values; this.log = log;
  }
  bind(...values) { return new D1Statement(this.database, this.sql, values, this.log); }
  first() { this.log?.push(this.sql); return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { this.log?.push(this.sql); return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() {
    this.log?.push(this.sql);
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) } };
  }
}

class LocalD1 {
  constructor() {
    this.database = new DatabaseSync(':memory:');
    this.database.exec('PRAGMA foreign_keys = ON');
    this.log = null;
  }
  prepare(sql) { return new D1Statement(this.database, sql, [], this.log); }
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

const MIGRATIONS = ['0001_init.sql', '0002_auth_exchange.sql', '0003_friends.sql', '0004_daily_trust.sql',
  '0005_traveler_progression.sql', '0006_achievement_community.sql', '0007_progression_integrity.sql',
  '0008_referral_credits.sql', '0010_draw_ink.sql', '0011_daily_draw_sessions.sql', '0012_flagship_config.sql',
  '0013_place_bests_and_draw_retention.sql', '0014_daily_draw_canonical_days.sql', '0015_top_friends.sql',
  '0016_personal_invites.sql', '0017_daily_pin_canonical_days.sql', '0018_unique_handles.sql',
  '0019_friend_requests.sql'];

async function fixture() {
  const DB = new LocalD1();
  for (const name of MIGRATIONS) await DB.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  return { DB, BETTER_AUTH_SECRET: 'test-secret-for-requests' };
}

async function addUser(env, id) {
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
    VALUES (?, ?, ?, 1, ?, ?)`).bind(id, id, `${id}@example.test`, now, now).run();
}

async function call(env, id, method, path, input, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  if (id) headers.set('x-test-user', id);
  if (input !== undefined) headers.set('content-type', 'application/json');
  const request = new Request(`https://worker.test${path}`, {
    method, headers, body: method === 'GET' || input === undefined ? undefined : JSON.stringify(input),
  });
  const response = await handleFriends(request, env, auth);
  const text = response.status === 204 ? '' : await response.text();
  return { status: response.status, text, body: text ? JSON.parse(text) : null };
}

const post = (env, id, path, input = {}, headers) => call(env, id, 'POST', path, input, headers);
const get = (env, id, path) => call(env, id, 'GET', path);

// A signed-in player with a display name; the handle auto-assigns from the name.
async function player(env, id, displayName = id) {
  await addUser(env, id);
  const named = await post(env, id, '/v1/friends/profile', { displayName });
  assert.equal(named.status, 200);
  return named.body.me.handle;
}

const find = (env, id, handle, headers) => post(env, id, '/v1/friends/lookup', { handle }, headers);

async function send(env, from, handle) {
  const found = await find(env, from, handle);
  assert.equal(found.status, 200);
  assert.ok(found.body.result?.target, `no target for ${handle}: ${found.text}`);
  return post(env, from, '/v1/friends/requests', { target: found.body.result.target });
}

const rows = (env, sql, ...binds) => env.DB.database.prepare(sql).all(...binds);
const friendCount = (env, id) => rows(env, 'SELECT COUNT(*) AS n FROM friendships WHERE account_id = ?', id)[0].n;
const lookupRows = (env, bucket) => rows(env, 'SELECT * FROM lookup_events WHERE bucket = ?', bucket).length;

async function pair(t) {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  await player(env, 'b', 'Ben');
  return env;
}

// --- Lookup ---

test('lookup folds case, @ and underscore/0/1 and returns the stored handle', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  await player(env, 's', 'Sean');
  for (const typed of ['@Sean', 'sean', '  SEAN ', '@@sean', 'se_an', 'S_E_A_N', '@sean']) {
    const found = await find(env, 'a', typed);
    if (typed === '@@sean') { assert.equal(found.text, '{"result":null}'); continue; }
    assert.equal(found.status, 200, typed);
    assert.equal(found.body.result.handle, 'sean', typed);
    assert.equal(found.body.result.displayName, 'Sean');
    assert.equal(found.body.result.relation, 'none');
  }
});

test('every hidden case answers the same 200 bytes', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  await player(env, 'off', 'Offy');
  await post(env, 'off', '/v1/friends/profile', { requestsOpen: false });
  await player(env, 'm', 'Moved');
  assert.equal((await post(env, 'm', '/v1/friends/handle', { handle: 'moved_new' })).status, 200);
  // held key (another owner), held key (your own old handle), reserved, barred, malformed
  const queries = ['nobody', 'moved', 'admin', 'root', 'se an', 'ab', '9x', 'séan', 'x'.repeat(21), 'offy', '!!'];
  const texts = [];
  for (const query of queries) {
    const found = await find(env, 'a', query);
    assert.equal(found.status, 200, query);
    texts.push(found.text);
  }
  const own = await find(env, 'm', 'moved');
  texts.push(own.text);
  const nonString = await post(env, 'a', '/v1/friends/lookup', { handle: 5 });
  assert.equal(nonString.status, 400);
  assert.deepEqual(new Set(texts), new Set(['{"result":null}']));
});

test('lookup runs exactly one statement of the lookup shape and one event per bucket', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  await player(env, 'b', 'Ben');
  for (const query of ['ben', 'nobody', 'se an', 'admin', '!!']) {
    env.DB.log = [];
    const found = await find(env, 'a', query, { 'cf-connecting-ip': '203.0.113.9' });
    assert.equal(found.status, 200);
    const lookups = env.DB.log.filter((sql) => /FROM handle_claims/.test(sql));
    assert.equal(lookups.length, 1, query);
    assert.equal(env.DB.log.filter((sql) => /INSERT INTO lookup_events/.test(sql)).length, 2, query);
  }
  env.DB.log = null;
  assert.equal(lookupRows(env, 'a:a'), 5);
  const ipBuckets = rows(env, "SELECT DISTINCT bucket FROM lookup_events WHERE bucket LIKE 'ip:%'");
  assert.equal(ipBuckets.length, 1);
  assert.ok(!JSON.stringify(ipBuckets).includes('203.0.113.9'));
});

test('the shipped lookupByHandle also touches D1 once for malformed and reserved input', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  for (const query of ['ana', '!!', 'sea', 'admin', 5, undefined]) {
    env.DB.log = [];
    await lookupByHandle(env, query);
    assert.equal(env.DB.log.length, 1, String(query));
  }
  env.DB.log = null;
});

test('no lookup response leaves before the 250 ms floor', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  await player(env, 'b', 'Ben');
  for (const query of ['ben', 'nobody', 'se an']) {
    const started = Date.now();
    await find(env, 'a', query);
    assert.ok(Date.now() - started >= 248, `${query} took ${Date.now() - started}`);
  }
});

test('relation is right for self, friend, none, outgoing, declined, incoming, cooldown and caps', async (t) => {
  const env = await fixture(t);
  const [ha] = [await player(env, 'a', 'Ana')];
  const hb = await player(env, 'b', 'Ben');
  const hc = await player(env, 'c', 'Cy');
  const hd = await player(env, 'd', 'Di');
  assert.equal((await find(env, 'a', ha)).body.result.relation, 'self');
  assert.equal((await find(env, 'a', hb)).body.result.relation, 'none');
  // outgoing, and declined must equal pending
  assert.equal((await send(env, 'a', hb)).body.status, 'sent');
  const pending = await find(env, 'a', hb);
  assert.equal(pending.body.result.relation, 'outgoing');
  const id = rows(env, 'SELECT id FROM friend_requests')[0].id;
  assert.equal((await post(env, 'b', '/v1/friends/requests/decline', { requestId: id })).status, 204);
  const declined = await find(env, 'a', hb);
  assert.deepEqual(declined.body, pending.body);
  assert.equal((await find(env, 'b', ha)).body.result.relation, 'none'); // declined is not "incoming"
  // incoming
  assert.equal((await send(env, 'c', ha)).body.status, 'sent');
  assert.equal((await find(env, 'a', hc)).body.result.relation, 'incoming');
  // friend
  assert.equal((await send(env, 'd', ha)).body.status, 'sent');
  await post(env, 'a', '/v1/friends/requests/accept', { requestId: rows(env, "SELECT id FROM friend_requests WHERE from_id = 'd'")[0].id });
  assert.equal((await find(env, 'a', hd)).body.result.relation, 'friend');
  assert.equal((await find(env, 'a', hd)).body.result.friendId, 'd');
  // cooldown after a cancel
  const cid = rows(env, "SELECT id FROM friend_requests WHERE from_id = 'a' AND to_id = 'b'")[0].id;
  await post(env, 'a', '/v1/friends/requests/cancel', { requestId: cid });
  const cooled = await find(env, 'a', hb);
  assert.equal(cooled.body.result.relation, 'cooldown');
  assert.equal(cooled.body.result.retryAt, rows(env, 'SELECT expires_at FROM friend_requests WHERE id = ?', cid)[0].expires_at + 30 * DAY);
  assert.ok(!('target' in cooled.body.result));
});

test('outgoing and friend caps show as their own relations', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  const stranger = await player(env, 'z', 'Zed');
  const now = Date.now();
  for (let index = 0; index < 20; index += 1) {
    await addUser(env, `o${index}`);
    await env.DB.prepare(`INSERT INTO friend_requests (id, from_id, to_id, pair_key, created_at, expires_at)
      VALUES (?, 'a', ?, ?, ?, ?)`).bind(`r${index}`, `o${index}`, `a:o${index}`, now, now + 30 * DAY).run();
  }
  assert.equal((await find(env, 'a', stranger)).body.result.relation, 'outgoing_cap');
  await env.DB.prepare('DELETE FROM friend_requests').run();
  for (let index = 20; index < 50; index += 1) await addUser(env, `o${index}`);
  for (let index = 0; index < 50; index += 1) {
    await env.DB.prepare('INSERT INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?)').bind('a', `o${index}`, now).run();
  }
  assert.equal((await find(env, 'a', stranger)).body.result.relation, 'friend_cap');
});

test('requests off hides from strangers, not from friends or yourself', async (t) => {
  const env = await fixture(t);
  const ha = await player(env, 'a', 'Ana');
  const hb = await player(env, 'b', 'Ben');
  await player(env, 'c', 'Cy');
  await send(env, 'a', hb);
  await post(env, 'b', '/v1/friends/requests/accept', { requestId: rows(env, 'SELECT id FROM friend_requests')[0].id });
  await post(env, 'b', '/v1/friends/profile', { requestsOpen: false });
  assert.equal((await find(env, 'a', hb)).body.result.relation, 'friend');
  assert.equal((await find(env, 'b', hb)).body.result.relation, 'self');
  assert.equal((await find(env, 'c', hb)).text, '{"result":null}');
  assert.ok(ha);
});

test('a hit carries no account id, level, stats or xp', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  const hb = await player(env, 'b', 'Ben');
  const found = await find(env, 'a', hb);
  assert.deepEqual(Object.keys(found.body.result).sort(), ['displayName', 'handle', 'relation', 'seal', 'target']);
  assert.ok(!found.text.includes('"b"'));
  assert.ok(!/friendId|level|xp|stats|accountId/.test(found.text));
  assert.deepEqual(Object.keys(found.body.result.seal).sort(), ['disc', 'initials']);
});

test('lookup limits: 20 an hour, 60 a day, 120 an hour per IP, hits count', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  const hb = await player(env, 'b', 'Ben');
  const now = Date.now();
  // 19 events in the last hour, then a hit is the 20th, the next is refused.
  for (let index = 0; index < 19; index += 1) {
    await env.DB.prepare('INSERT INTO lookup_events (bucket, created_at) VALUES (?, ?)').bind('a:a', now - 1000 * (index + 1)).run();
  }
  assert.equal((await find(env, 'a', hb)).status, 200);
  const refused = await find(env, 'a', hb);
  assert.equal(refused.status, 429);
  assert.equal(refused.body.code, 'LOOKUP_LIMIT');
  assert.ok(refused.body.retryAt > now && refused.body.retryAt <= now + HOUR);
  // Day: 59 old events outside the hour, the 60th passes, the 61st fails.
  await env.DB.prepare('DELETE FROM lookup_events').run();
  for (let index = 0; index < 59; index += 1) {
    await env.DB.prepare('INSERT INTO lookup_events (bucket, created_at) VALUES (?, ?)').bind('a:a', now - 2 * HOUR - index * 1000).run();
  }
  assert.equal((await find(env, 'a', hb)).status, 200);
  const dayRefused = await find(env, 'a', hb);
  assert.equal(dayRefused.status, 429);
  assert.ok(dayRefused.body.retryAt > now + HOUR);
  // IP: 120 an hour.
  await env.DB.prepare('DELETE FROM lookup_events').run();
  const headers = { 'cf-connecting-ip': '198.51.100.7' };
  assert.equal((await find(env, 'b', hb, headers)).status, 200);
  const bucket = rows(env, "SELECT bucket FROM lookup_events WHERE bucket LIKE 'ip:%'")[0].bucket;
  for (let index = 0; index < 118; index += 1) {
    await env.DB.prepare('INSERT INTO lookup_events (bucket, created_at) VALUES (?, ?)').bind(bucket, now - 1000 - index).run();
  }
  assert.equal((await find(env, 'b', hb, headers)).status, 200);
  assert.equal((await find(env, 'b', hb, headers)).status, 429);
});

test('searching does not spend invite attempts', async (t) => {
  const env = await fixture(t);
  await player(env, 'a', 'Ana');
  await player(env, 'b', 'Ben');
  for (let index = 0; index < 20; index += 1) await find(env, 'a', 'nobody');
  assert.equal(lookupRows(env, 'a:a'), 20);
  assert.equal(rows(env, 'SELECT COUNT(*) AS n FROM friend_attempt_events')[0].n, 0);
  const invite = await post(env, 'b', '/v1/friends/invites');
  const accepted = await post(env, 'a', '/v1/friends/invites/accept', { token: invite.body.token });
  assert.equal(accepted.status, 200);
});

// --- Send ---

test('a valid target creates one pending row and a re-send is idempotent', async (t) => {
  const env = await pair(t);
  const token = (await find(env, 'a', 'ben')).body.result.target;
  const first = await post(env, 'a', '/v1/friends/requests', { target: token });
  assert.equal(first.status, 200);
  assert.equal(first.body.status, 'sent');
  assert.equal(first.body.request.handle, 'ben');
  const again = await post(env, 'a', '/v1/friends/requests', { target: token });
  assert.equal(again.body.status, 'sent');
  assert.equal(rows(env, 'SELECT * FROM friend_requests').length, 1);
});

test('bad, expired, foreign and tampered targets, and turning requests off, give TARGET_INVALID', async (t) => {
  const env = await pair(t);
  await player(env, 'c', 'Cy');
  const token = (await find(env, 'a', 'ben')).body.result.target;
  assert.equal((await post(env, 'c', '/v1/friends/requests', { target: token })).body.code, 'TARGET_INVALID');
  const tampered = `${token.slice(0, -2)}${token.endsWith('AA') ? 'BB' : 'AA'}`;
  assert.equal((await post(env, 'a', '/v1/friends/requests', { target: tampered })).status, 404);
  assert.equal((await post(env, 'a', '/v1/friends/requests', { target: 'nonsense' })).status, 404);
  assert.equal((await post(env, 'a', '/v1/friends/requests', {})).status, 404);
  const realNow = Date.now;
  Date.now = () => realNow() + 16 * 60 * 1000;
  try { assert.equal((await post(env, 'a', '/v1/friends/requests', { target: token })).body.code, 'TARGET_INVALID'); }
  finally { Date.now = realNow; }
  await post(env, 'b', '/v1/friends/profile', { requestsOpen: false });
  const off = await post(env, 'a', '/v1/friends/requests', { target: token });
  assert.equal(off.status, 404);
  assert.equal(off.body.code, 'TARGET_INVALID');
  assert.equal(rows(env, 'SELECT * FROM friend_requests').length, 0);
});

test('mutual requests make friends at once', async (t) => {
  const env = await pair(t);
  await send(env, 'b', 'ana');
  const sent = await send(env, 'a', 'ben');
  assert.equal(sent.body.status, 'friends');
  assert.equal(sent.body.friend.friendId, 'b');
  assert.equal(friendCount(env, 'a'), 1);
  assert.equal(friendCount(env, 'b'), 1);
  assert.equal(rows(env, 'SELECT status FROM friend_requests')[0].status, 'accepted');
});

test('changing your mind: a declined sender is accepted by a send before expiry', async (t) => {
  const env = await pair(t);
  await send(env, 'a', 'ben');
  await post(env, 'b', '/v1/friends/requests/decline', { requestId: rows(env, 'SELECT id FROM friend_requests')[0].id });
  const back = await send(env, 'b', 'ana');
  assert.equal(back.body.status, 'friends');
  assert.equal(friendCount(env, 'a'), 1);
});

test('cooldown is expires_at + 30 days for a decline, an expiry and a cancel alike; the recipient is never blocked', async (t) => {
  const env = await pair(t);
  for (const ending of ['declined', 'expired', 'cancelled']) {
    await env.DB.prepare('DELETE FROM friend_requests').run();
    const token = (await find(env, 'a', 'ben')).body.result.target;
    assert.equal((await post(env, 'a', '/v1/friends/requests', { target: token })).body.status, 'sent');
    const row = rows(env, 'SELECT id FROM friend_requests')[0];
    if (ending === 'declined') {
      await post(env, 'b', '/v1/friends/requests/decline', { requestId: row.id });
      // Still "sent" to the sender until the expiry.
      assert.equal((await post(env, 'a', '/v1/friends/requests', { target: token })).body.status, 'sent');
    }
    if (ending === 'cancelled') assert.equal((await post(env, 'a', '/v1/friends/requests/cancel', { requestId: row.id })).status, 204);
    if (ending !== 'cancelled') {
      await env.DB.prepare('UPDATE friend_requests SET expires_at = ? WHERE id = ?').bind(Date.now() - 1000, row.id).run();
    }
    const expiry = rows(env, 'SELECT expires_at FROM friend_requests WHERE id = ?', row.id)[0].expires_at;
    const blocked = await post(env, 'a', '/v1/friends/requests', { target: token });
    assert.equal(blocked.status, 429, ending);
    assert.equal(blocked.body.code, 'REQUEST_COOLDOWN');
    assert.equal(blocked.body.retryAt, expiry + 30 * DAY, ending);
    // The recipient may still ask the sender.
    const reverse = await send(env, 'b', 'ana');
    assert.equal(reverse.status, 200, ending);
    await env.DB.prepare('DELETE FROM friendships').run();
  }
});

test('the 21st outstanding request is refused, and declined rows count toward the 20', async (t) => {
  const env = await pair(t);
  const now = Date.now();
  const minted = (await find(env, 'a', 'ben')).body.result.target;
  for (let index = 0; index < 20; index += 1) {
    await addUser(env, `o${index}`);
    await env.DB.prepare(`INSERT INTO friend_requests (id, from_id, to_id, pair_key, status, created_at, expires_at)
      VALUES (?, 'a', ?, ?, ?, ?, ?)`).bind(`r${index}`, `o${index}`, `a:o${index}`, index % 2 ? 'declined' : 'pending', now, now + 30 * DAY).run();
  }
  const capped = (await find(env, 'a', 'ben')).body.result;
  assert.equal(capped.relation, 'outgoing_cap');
  assert.equal(capped.target, undefined);
  const refused = await post(env, 'a', '/v1/friends/requests', { target: minted });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'REQUEST_LIMIT');
});

test('friend limit, self request and already friends', async (t) => {
  const env = await pair(t);
  const token = (await find(env, 'a', 'ben')).body.result.target;
  const now = Date.now();
  for (let index = 0; index < 50; index += 1) {
    await addUser(env, `f${index}`);
    await env.DB.prepare('INSERT INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?)').bind('a', `f${index}`, now).run();
  }
  const limited = await post(env, 'a', '/v1/friends/requests', { target: token });
  assert.equal(limited.status, 409);
  assert.equal(limited.body.code, 'FRIEND_LIMIT');
  await env.DB.prepare('DELETE FROM friendships').run();
  await env.DB.prepare('INSERT INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?), (?, ?, ?)')
    .bind('a', 'b', now, 'b', 'a', now).run();
  const already = await post(env, 'a', '/v1/friends/requests', { target: token });
  assert.equal(already.status, 409);
  assert.equal(already.body.code, 'ALREADY_FRIENDS');
});

test('a stale pending row past the cooldown does not block a new send', async (t) => {
  const env = await pair(t);
  await send(env, 'a', 'ben');
  const old = Date.now() - 61 * DAY;
  await env.DB.prepare('UPDATE friend_requests SET created_at = ?, expires_at = ?').bind(old, old + 30 * DAY).run();
  const again = await send(env, 'a', 'ben');
  assert.equal(again.body.status, 'sent');
  const all = rows(env, 'SELECT status FROM friend_requests ORDER BY created_at');
  assert.deepEqual(all.map((row) => row.status), ['expired', 'pending']);
});

test('two simultaneous opposite sends end as one friendship', async (t) => {
  const env = await pair(t);
  const [fromA, fromB] = await Promise.all([find(env, 'a', 'ben'), find(env, 'b', 'ana')]);
  const results = await Promise.all([
    post(env, 'a', '/v1/friends/requests', { target: fromA.body.result.target }),
    post(env, 'b', '/v1/friends/requests', { target: fromB.body.result.target }),
  ]);
  assert.ok(results.every((result) => result.status === 200), JSON.stringify(results.map((r) => r.text)));
  assert.equal(friendCount(env, 'a'), 1);
  assert.equal(friendCount(env, 'b'), 1);
  assert.equal(rows(env, "SELECT * FROM friend_requests WHERE status = 'pending'").length, 0);
});

// --- Accept, decline, cancel ---

test('accept makes both friendships and pays no referral', async (t) => {
  const env = await pair(t);
  await send(env, 'a', 'ben');
  const id = rows(env, 'SELECT id FROM friend_requests')[0].id;
  const accepted = await post(env, 'b', '/v1/friends/requests/accept', { requestId: id });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.friend.friendId, 'a');
  assert.equal(friendCount(env, 'a'), 1);
  assert.equal(friendCount(env, 'b'), 1);
  assert.equal(rows(env, 'SELECT * FROM referral_credits').length, 0);
});

test('accept at 50 friends keeps the request pending', async (t) => {
  const env = await pair(t);
  await send(env, 'a', 'ben');
  const id = rows(env, 'SELECT id FROM friend_requests')[0].id;
  for (let index = 0; index < 50; index += 1) {
    await addUser(env, `f${index}`);
    await env.DB.prepare('INSERT INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?)').bind('b', `f${index}`, Date.now()).run();
  }
  const refused = await post(env, 'b', '/v1/friends/requests/accept', { requestId: id });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'FRIEND_LIMIT');
  assert.equal(rows(env, 'SELECT status FROM friend_requests')[0].status, 'pending');
});

test("accepting or declining someone else's, an expired or a cancelled request is REQUEST_GONE", async (t) => {
  const env = await pair(t);
  await player(env, 'c', 'Cy');
  await send(env, 'a', 'ben');
  const id = rows(env, 'SELECT id FROM friend_requests')[0].id;
  assert.equal((await post(env, 'c', '/v1/friends/requests/accept', { requestId: id })).body.code, 'REQUEST_GONE');
  assert.equal((await post(env, 'c', '/v1/friends/requests/decline', { requestId: id })).body.code, 'REQUEST_GONE');
  assert.equal((await post(env, 'a', '/v1/friends/requests/accept', { requestId: id })).body.code, 'REQUEST_GONE');
  await env.DB.prepare('UPDATE friend_requests SET expires_at = ?').bind(Date.now() - 1).run();
  assert.equal((await post(env, 'b', '/v1/friends/requests/accept', { requestId: id })).status, 404);
  assert.equal((await post(env, 'b', '/v1/friends/requests/decline', { requestId: id })).status, 404);
  await env.DB.prepare("UPDATE friend_requests SET status = 'cancelled', expires_at = ?").bind(Date.now() + DAY).run();
  assert.equal((await post(env, 'b', '/v1/friends/requests/accept', { requestId: id })).status, 404);
  assert.equal((await post(env, 'b', '/v1/friends/requests/accept', { requestId: 5 })).status, 404);
});

test('a decline is invisible to the sender, and cancel works the same on both', async (t) => {
  const env = await pair(t);
  await player(env, 'c', 'Cyrus');
  await send(env, 'a', 'ben');
  await send(env, 'a', 'cyrus');
  const before = (await get(env, 'a', '/v1/friends')).body.requests.outgoing;
  const [forB] = rows(env, "SELECT id FROM friend_requests WHERE to_id = 'b'");
  await post(env, 'b', '/v1/friends/requests/decline', { requestId: forB.id });
  const after = (await get(env, 'a', '/v1/friends')).body.requests.outgoing;
  assert.deepEqual(after, before);
  assert.equal(after.length, 2);
  const cancelDeclined = await post(env, 'a', '/v1/friends/requests/cancel', { requestId: forB.id });
  const [forC] = rows(env, "SELECT id FROM friend_requests WHERE to_id = 'c'");
  const cancelPending = await post(env, 'a', '/v1/friends/requests/cancel', { requestId: forC.id });
  assert.equal(cancelDeclined.status, 204);
  assert.equal(cancelPending.status, 204);
  assert.equal((await get(env, 'a', '/v1/friends')).body.requests.outgoing.length, 0);
  assert.equal((await post(env, 'a', '/v1/friends/requests/cancel', { requestId: forC.id })).status, 404);
});

test('already friends by invite while a request is pending', async (t) => {
  const env = await pair(t);
  await send(env, 'a', 'ben');
  const id = rows(env, 'SELECT id FROM friend_requests')[0].id;
  const invite = await post(env, 'a', '/v1/friends/invites');
  assert.equal((await post(env, 'b', '/v1/friends/invites/accept', { token: invite.body.token })).status, 200);
  assert.equal((await get(env, 'b', '/v1/friends')).body.requests.incoming.length, 0);
  assert.equal((await get(env, 'a', '/v1/friends')).body.requests.outgoing.length, 0);
  const accepted = await post(env, 'b', '/v1/friends/requests/accept', { requestId: id });
  assert.equal(accepted.status, 200);
  assert.equal(friendCount(env, 'a'), 1);
});

// --- Lists, badge, privacy, lifecycle ---

test('incoming is newest first, capped at 50, excludes expired and always has a handle', async (t) => {
  const env = await fixture(t);
  await player(env, 'me', 'Me');
  const now = Date.now();
  for (let index = 0; index < 53; index += 1) {
    await player(env, `u${index}`, `User ${index}`);
    await env.DB.prepare(`INSERT INTO friend_requests (id, from_id, to_id, pair_key, created_at, expires_at)
      VALUES (?, ?, 'me', ?, ?, ?)`).bind(`r${index}`, `u${index}`, `me:u${index}`, now - index * 1000, now + 30 * DAY).run();
  }
  await env.DB.prepare("UPDATE friend_requests SET expires_at = ? WHERE id = 'r0'").bind(now - 1).run();
  await env.DB.prepare("UPDATE profiles SET handle = NULL WHERE account_id = 'u1'").run();
  const { incoming } = (await get(env, 'me', '/v1/friends')).body.requests;
  assert.ok(incoming.length <= 50 && incoming.length > 40);
  assert.ok(incoming.every((entry) => entry.handle && entry.displayName));
  assert.ok(!incoming.some((entry) => entry.requestId === 'r0' || entry.requestId === 'r1'));
  const times = incoming.map((entry) => entry.sentAt);
  assert.deepEqual(times, [...times].sort((x, y) => y - x));
  assert.ok(incoming.every((entry) => !('friendId' in entry) && !('level' in entry)));
});

test('unseen counts new requests and acceptances; seen zeroes it and the rows stay', async (t) => {
  const env = await pair(t);
  await player(env, 'c', 'Cy');
  await send(env, 'b', 'ana');
  await send(env, 'c', 'ana');
  const first = await get(env, 'a', '/v1/friends');
  assert.equal(first.body.requests.incoming.length, 2);
  assert.equal(first.body.requests.unseen, 2);
  assert.equal((await get(env, 'a', '/v1/friends/requests/summary')).body.unseen, 2);
  assert.equal((await post(env, 'a', '/v1/friends/requests/seen', {})).status, 204);
  const after = await get(env, 'a', '/v1/friends');
  assert.equal(after.body.requests.unseen, 0);
  assert.equal(after.body.requests.incoming.length, 2);
});

test('an acceptance shows once in accepted, then not after seen', async (t) => {
  const env = await pair(t);
  await send(env, 'a', 'ben');
  await post(env, 'b', '/v1/friends/requests/accept', { requestId: rows(env, 'SELECT id FROM friend_requests')[0].id });
  const first = await get(env, 'a', '/v1/friends');
  assert.deepEqual(first.body.requests.accepted, [{ friendId: 'b', displayName: 'Ben', handle: 'ben' }]);
  assert.equal(first.body.requests.unseen, 1);
  await post(env, 'a', '/v1/friends/requests/seen', {});
  const second = await get(env, 'a', '/v1/friends');
  assert.deepEqual(second.body.requests.accepted, []);
  assert.equal(second.body.requests.unseen, 0);
});

test('requestsOpen round-trips, rejects non-booleans, and keeps incoming rows acceptable', async (t) => {
  const env = await pair(t);
  assert.equal((await get(env, 'b', '/v1/friends')).body.me.requestsOpen, true);
  await send(env, 'a', 'ben');
  const off = await post(env, 'b', '/v1/friends/profile', { requestsOpen: false });
  assert.equal(off.body.me.requestsOpen, false);
  assert.equal((await get(env, 'b', '/v1/friends')).body.me.requestsOpen, false);
  assert.equal((await post(env, 'b', '/v1/friends/profile', { requestsOpen: 'no' })).status, 400);
  assert.equal((await post(env, 'b', '/v1/friends/profile', { requestsOpen: 0 })).status, 400);
  const accepted = await post(env, 'b', '/v1/friends/requests/accept', { requestId: rows(env, 'SELECT id FROM friend_requests')[0].id });
  assert.equal(accepted.status, 200);
  assert.equal((await post(env, 'b', '/v1/friends/profile', { requestsOpen: true })).body.me.requestsOpen, true);
});

test('deleting an account cascades its requests on both sides', async (t) => {
  const env = await pair(t);
  await send(env, 'a', 'ben');
  await env.DB.prepare('DELETE FROM "user" WHERE id = ?').bind('b').run();
  assert.equal(rows(env, 'SELECT * FROM friend_requests').length, 0);
});

test('prunes delete only rows past their windows', async (t) => {
  const env = await pair(t);
  await player(env, 'c', 'Cy');
  await player(env, 'd', 'Di');
  const now = Date.now();
  await env.DB.prepare('INSERT INTO lookup_events (bucket, created_at) VALUES (?, ?), (?, ?)')
    .bind('a:a', now - 3 * DAY, 'a:a', now - DAY).run();
  for (const [id, to, expires] of [['old', 'b', now - 31 * DAY], ['cooling', 'c', now - 10 * DAY], ['live', 'd', now + DAY]]) {
    await env.DB.prepare(`INSERT INTO friend_requests (id, from_id, to_id, pair_key, status, created_at, expires_at)
      VALUES (?, 'a', ?, ?, 'expired', ?, ?)`).bind(id, to, `a:${to}`, expires - 30 * DAY, expires).run();
  }
  await pruneFriendRequests(env, now);
  assert.equal(lookupRows(env, 'a:a'), 1);
  assert.deepEqual(rows(env, 'SELECT id FROM friend_requests ORDER BY id').map((row) => row.id), ['cooling', 'live']);
});

test('before the schema exists, GET /v1/friends has no requests object', async (t) => {
  const env = await fixture(t);
  await env.DB.exec('DROP TABLE friend_requests');
  await addUser(env, 'a');
  const listed = await get(env, 'a', '/v1/friends');
  assert.equal(listed.status, 200);
  assert.ok(!('requests' in listed.body));
});
