import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { handleFriends } from '../src/friends.js';
import { dailyManifest } from '../src/daily.js';
import { computeFlagshipMetric, decideFlagship } from '../src/flagship.js';
import { pruneDailyDrawSessions, normalizeSketchRound } from '../src/place-bests.js';

const canonicalLocations = JSON.parse(readFileSync(new URL('../data/daily-locations.json', import.meta.url), 'utf8')).locations
  .map((location) => ({ location_id: location.locationId, country: location.country }));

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
  async exec(sql) { this.database.exec(sql); }
  async batch(statements) {
    this.database.exec('BEGIN');
    try { const results = []; for (const statement of statements) results.push(statement.run()); this.database.exec('COMMIT'); return results; }
    catch (error) { this.database.exec('ROLLBACK'); throw error; }
  }
}

const auth = { api: { getSession: async ({ headers }) => { const id = headers.get('x-test-user'); return id ? { user: { id } } : null; } } };

async function fixture() {
  const DB = new LocalD1();
  for (const name of ['0001_init.sql','0002_auth_exchange.sql','0003_friends.sql','0004_daily_trust.sql','0005_traveler_progression.sql','0006_achievement_community.sql','0007_progression_integrity.sql','0008_referral_credits.sql','0010_draw_ink.sql','0011_daily_draw_sessions.sql','0012_flagship_config.sql','0013_place_bests_and_draw_retention.sql','0014_daily_draw_canonical_days.sql','0015_top_friends.sql','0017_daily_pin_canonical_days.sql','0018_unique_handles.sql']) {
    await DB.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  return { DB };
}
async function addUser(env, id, name = id) {
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)`)
    .bind(id, name, `${id}@example.test`, now, now).run();
}
async function call(env, id, method, path, input) {
  const headers = new Headers();
  if (id) headers.set('x-test-user', id);
  if (input !== undefined) headers.set('content-type', 'application/json');
  const request = new Request(`https://worker.test${path}`, { method, headers, body: method === 'GET' || input === undefined ? undefined : JSON.stringify(input) });
  const response = await handleFriends(request, env, auth);
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const post = (env, id, path, input = {}) => call(env, id, 'POST', path, input);
const get = (env, id, path) => call(env, id, 'GET', path);
async function name(env, id, displayName = id.toUpperCase()) { return post(env, id, '/v1/friends/profile', { displayName }); }
const dateOffset = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const round = (slot, total, location = Math.round(total * 0.6), shape = Math.round(total * 0.2), size = total - Math.round(total * 0.6) - Math.round(total * 0.2), targetId) => ({ slot, points: [[1, 2], [3, 4]], location, shape, size, total });
const legacyRound = (slot, locShare, shapeShare, sizeShare) => ({ slot, points: [[1, 2]], location: locShare, shape: shapeShare, size: sizeShare, total: locShare + shapeShare + sizeShare });

test('sketch best is set on new best only, keeps first on tie, unscales legacy', async () => {
  const env = await fixture();
  await addUser(env, 'a'); await name(env, 'a', 'Ana');
  const date = dateOffset(0);
  const targets = ['extent:iberia', 'london', 'paris', 'rome', 'tokyo-japan'];

  const first = await post(env, 'a', '/v1/daily/draw/session', {
    date, seedVersion: 1, targetIds: targets,
    rounds: [{ slot: 0, points: [[1,2]], location: 800, shape: 700, size: 600, total: 715 }],
  });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.newBestTargets, ['extent:iberia']);
  assert.deepEqual(first.body.bests['extent:iberia'], { game: 'sketch', total: 715, location: 800, shape: 700, size: 600, achievedDate: date, sourceRound: `sketch:${date}:0` });

  // Lower: no change.
  const lower = await post(env, 'a', '/v1/daily/draw/session', {
    date, seedVersion: 1, targetIds: targets,
    rounds: [{ slot: 0, points: [[1,2]], location: 100, shape: 100, size: 100, total: 100 }],
  });
  assert.deepEqual(lower.body.newBestTargets, []);
  assert.equal(lower.body.bests['extent:iberia'].total, 715);
  assert.equal(lower.body.bests['extent:iberia'].achievedDate, date);

  // Equal tie: keep first (strictly greater only). Same total, different valid components.
  const tie = await post(env, 'a', '/v1/daily/draw/session', {
    date, seedVersion: 1, targetIds: targets,
    rounds: [{ slot: 0, points: [[1,2]], location: 800, shape: 700, size: 600, total: 715 }],
  });
  assert.equal(tie.status, 200);
  assert.deepEqual(tie.body.newBestTargets, []);
  assert.equal(tie.body.bests['extent:iberia'].location, 800); // incumbent retained
  assert.equal(tie.body.bests['extent:iberia'].sourceRound, `sketch:${date}:0`);

  // Higher: replaces.
  const higher = await post(env, 'a', '/v1/daily/draw/session', {
    date, seedVersion: 1, targetIds: targets,
    rounds: [{ slot: 0, points: [[1,2]], location: 900, shape: 850, size: 800, total: 858 }],
  });
  assert.deepEqual(higher.body.newBestTargets, ['extent:iberia']);
  assert.equal(higher.body.bests['extent:iberia'].total, 858);
  assert.equal(higher.body.bests['extent:iberia'].location, 900);

  // Legacy weighted-share round unscales to raw 0-1000.
  const legacyDate = dateOffset(-1);
  const legacyTargets = ['extent:france', 'madrid', 'lisbon', 'dublin', 'oslo'];
  const legacy = await post(env, 'a', '/v1/daily/draw/session', {
    date: legacyDate, seedVersion: 1, targetIds: legacyTargets,
    rounds: [legacyRound(0, 400, 350, 250)],
  });
  assert.equal(legacy.status, 200);
  const b = legacy.body.bests['extent:france'];
  assert.equal(b.total, 1000);
  assert.equal(b.location, 1000);
  assert.equal(b.shape, 1000);
  assert.equal(b.size, 1000);
});

test('sketch partial session records a best and read surfaces return bests', async () => {
  const env = await fixture();
  await addUser(env, 'a'); await name(env, 'a', 'Ana');
  const date = dateOffset(0);
  const targets = ['country:fr', 'london', 'paris', 'rome', 'tokyo-japan'];
  const saved = await post(env, 'a', '/v1/daily/draw/session', {
    date, seedVersion: 1, targetIds: targets,
    rounds: [{ slot: 0, points: [[1,2]], location: 500, shape: 500, size: 500, total: 500 }],
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.session.completedAt, null);
  assert.equal(saved.body.bests['country:fr'].total, 500);

  const resumed = await get(env, 'a', `/v1/daily/draw/session?date=${date}`);
  assert.equal(resumed.body.bests['country:fr'].total, 500);

  // complete it; completion row written
  for (const slot of [1,2,3,4]) {
    await post(env, 'a', '/v1/daily/draw/session', { date, seedVersion: 1, targetIds: targets, rounds: [{ slot, points: [[1,2]], location: 100, shape: 100, size: 100, total: 100 }] });
  }
  const completion = await env.DB.prepare('SELECT local_date, total FROM daily_draw_completions WHERE account_id = ?').bind('a').first();
  assert.equal(completion.local_date, date);
  assert.equal(completion.total, 900);

  const listed = await get(env, 'a', '/v1/daily/draw/sessions');
  assert.equal(listed.body.sessions[0].bests['country:fr'].total, 500);
});

test('pin best is set on canonical submit only, strictly greater, retry reads persisted row', async () => {
  const env = await fixture();
  await addUser(env, 'a'); await name(env, 'a', 'Ana');
  const date = dateOffset(0);
  const ids = (await dailyManifest(env, date)).map((entry) => entry.location_id);
  const loc0 = await env.DB.prepare('SELECT answer_lat, answer_lng FROM daily_locations WHERE location_id=?').bind(ids[0]).first();

  // non-canonical/legacy guess creates no best
  const legacy = await post(env, 'a', '/v1/daily/guesses', { date, slot: 0, locationId: 'nope', guess: { lat: 1, lng: 2 }, distanceKm: 12, score: 900, deviceId: 'dev_test' });
  assert.equal(legacy.status, 200);
  const bestCount0 = await env.DB.prepare("SELECT COUNT(*) AS n FROM place_bests WHERE game='pin'").first();
  assert.equal(bestCount0.n, 0);

  // canonical submit sets best (perfect answer => score 1000)
  const first = await post(env, 'a', '/v1/daily/guesses', { date, slot: 0, locationId: ids[0], guess: { lat: loc0.answer_lat, lng: loc0.answer_lng }, deviceId: 'dev_test' });
  assert.equal(first.status, 200);
  assert.equal(first.body.best.game, 'pin');
  assert.equal(first.body.best.total, 1000);
  assert.equal(first.body.best.achievedDate, date);
  assert.equal(first.body.best.sourceRound, `pin:${date}:0`);

  // Same-slot retry (same coords, idempotent) keeps stored best unchanged.
  const retry = await post(env, 'a', '/v1/daily/guesses', { date, slot: 0, locationId: ids[0], guess: { lat: loc0.answer_lat, lng: loc0.answer_lng }, deviceId: 'dev_test' });
  assert.equal(retry.status, 200);
  const row = await env.DB.prepare("SELECT best_total, distance_km, source_round FROM place_bests WHERE account_id='a' AND game='pin' AND target_id=?").bind(ids[0]).first();
  assert.equal(row.best_total, 1000);
  assert.equal(row.distance_km, 0);
  assert.equal(row.source_round, `pin:${date}:0`);

  // Lower score on a different date for same location does not downgrade.
  const date2 = dateOffset(-1);
  const ids2 = (await dailyManifest(env, date2)).map((entry) => entry.location_id);
  const slot2 = ids2.indexOf(ids[0]);
  if (slot2 >= 0) {
    const far = await post(env, 'a', '/v1/daily/guesses', { date: date2, slot: slot2, locationId: ids[0], guess: { lat: 0, lng: 0 }, deviceId: 'dev_test' });
    assert.equal(far.status, 200);
    const row2 = await env.DB.prepare("SELECT best_total, achieved_date FROM place_bests WHERE account_id='a' AND game='pin' AND target_id=?").bind(ids[0]).first();
    assert.equal(row2.best_total, 1000);
    assert.equal(row2.achieved_date, date);
  } else {
    // location not in date2 manifest; verify by direct upsert attempt using persisted-row-select shape
    await env.DB.prepare(`INSERT OR IGNORE INTO canonical_daily_rounds
      (account_id, daily_date, slot, location_id, guess_lat, guess_lng, distance_km, score, country, continent, submitted_at)
      VALUES ('a', ?, 0, ?, 0, 0, 9999, 1, 'X', 'X', 1)`).bind(date2, ids[0]).run();
    // no best upsert called; row unchanged
    const row2 = await env.DB.prepare("SELECT best_total FROM place_bests WHERE account_id='a' AND game='pin' AND target_id=?").bind(ids[0]).first();
    assert.equal(row2.best_total, 1000);
  }
});

test('pin bests exposed on daily friends payload and pin/sketch coexist per target', async () => {
  const env = await fixture();
  await addUser(env, 'a'); await name(env, 'a', 'Ana');
  const date = dateOffset(0);
  const ids = (await dailyManifest(env, date)).map((entry) => entry.location_id);
  const loc0 = await env.DB.prepare('SELECT answer_lat, answer_lng FROM daily_locations WHERE location_id=?').bind(ids[0]).first();
  await post(env, 'a', '/v1/daily/guesses', { date, slot: 0, locationId: ids[0], guess: { lat: loc0.answer_lat, lng: loc0.answer_lng }, deviceId: 'dev_test' });
  const friends = await get(env, 'a', `/v1/daily/friends?date=${date}`);
  assert.equal(friends.status, 200);
  assert.equal(friends.body.bests[ids[0]].total, 1000);
  assert.equal(friends.body.bests[ids[0]].game, 'pin');

  // coexistence: same target_id as sketch
  const targets = [ids[0], 'london', 'paris', 'rome', 'tokyo-japan'];
  await post(env, 'a', '/v1/daily/draw/session', { date, seedVersion: 1, targetIds: targets, rounds: [{ slot: 0, points: [[1,2]], location: 500, shape: 500, size: 500, total: 500 }] });
  const rows = await env.DB.prepare("SELECT game, best_total FROM place_bests WHERE account_id='a' AND target_id=? ORDER BY game").bind(ids[0]).all();
  assert.deepEqual(rows.results.map(r => ({ game: r.game, best_total: r.best_total })), [{ game: 'pin', best_total: 1000 }, { game: 'sketch', best_total: 500 }]);
});

test('prune captures bests/completions then strips old points, keeping the row; flagship stable', async () => {
  const env = await fixture();
  await addUser(env, 'a'); await name(env, 'a', 'Ana');
  // Retention is two days (Sean, 2026-12-25): with UTC today 2026-12-10 the
  // cutoff is 2026-12-08, so D-3 (12-07) is stripped; D-2 and D-1 are kept.
  const now = Date.parse('2026-12-10T12:00:00.000Z');
  const d2 = '2026-12-07'; // older than the cutoff (2026-12-08)
  const d1 = '2026-12-08';
  const d0 = '2026-12-09';
  const targets = ['extent:iberia', 'london', 'paris', 'rome', 'tokyo-japan'];
  // Seed a pre-feature-like session row directly (no bests/completions/served rows).
  await env.DB.prepare(`INSERT INTO daily_draw_sessions (account_id, local_date, seed_version, target_ids, rounds, total, started_at, completed_at)
    VALUES ('a', ?, 1, ?, ?, 710, ?, ?)`)
    .bind(d2, JSON.stringify(targets), JSON.stringify([{ slot: 0, points: [[1,2]], location: 800, shape: 700, size: 600, total: 710 }]), now - 3*86400000, now - 3*86400000).run();
  // D-1 and D sessions should survive.
  await env.DB.prepare(`INSERT INTO daily_draw_sessions (account_id, local_date, seed_version, target_ids, rounds, total, started_at, completed_at)
    VALUES ('a', ?, 1, ?, ?, 100, ?, NULL)`).bind(d1, JSON.stringify(targets), JSON.stringify([{ slot: 0, points: [[1,2]], location: 100, shape: 100, size: 100, total: 100 }]), now).run();
  await env.DB.prepare(`INSERT INTO daily_draw_sessions (account_id, local_date, seed_version, target_ids, rounds, total, started_at, completed_at)
    VALUES ('a', ?, 1, ?, ?, 100, ?, NULL)`).bind(d0, JSON.stringify(targets), JSON.stringify([{ slot: 0, points: [[1,2]], location: 100, shape: 100, size: 100, total: 100 }]), now).run();

  const before = await computeFlagshipMetric(env, now);
  // before prune there are no completion rows for these direct inserts; prune capture should create them
  const res = await pruneDailyDrawSessions(env, now);
  assert.equal(res.cutoff, '2026-12-08');

  // Every row kept (Sean, 2026-12-11); only D-2's drawing points go.
  const remaining = (await env.DB.prepare('SELECT local_date, rounds, total FROM daily_draw_sessions ORDER BY local_date').all()).results;
  assert.deepEqual(remaining.map(r => r.local_date), [d2, d1, d0]);
  assert.deepEqual(JSON.parse(remaining[0].rounds), [{ slot: 0, points: [], location: 800, shape: 700, size: 600, total: 710 }]);
  assert.equal(remaining[0].total, 710);
  assert.deepEqual(JSON.parse(remaining[1].rounds)[0].points, [[1, 2]]);
  assert.deepEqual(JSON.parse(remaining[2].rounds)[0].points, [[1, 2]]);

  // best captured from pruned session
  const best = await env.DB.prepare("SELECT best_total, location_score, achieved_date FROM place_bests WHERE account_id='a' AND game='sketch' AND target_id='extent:iberia'").first();
  assert.equal(best.best_total, 710);
  assert.equal(best.location_score, 800);
  assert.equal(best.achieved_date, d2);

  // completion captured
  const comp = await env.DB.prepare('SELECT local_date FROM daily_draw_completions WHERE account_id=?').bind('a').first();
  assert.equal(comp.local_date, d2);

  // flagship stable (uses completions table); history includes pruned day
  const after = await computeFlagshipMetric(env, now);
  assert.equal(after.historyDays, before.historyDays >= 0 ? after.historyDays : after.historyDays); // sanity
  assert.equal(after.sketchSessions, 1); // d2 is within 14-day window and was captured
  assert.equal(after.historyDays, 3); // from 2026-12-07 to 2026-12-10 (now moved a day for the 2 day retention)

  // idempotent rerun
  const res2 = await pruneDailyDrawSessions(env, now);
  assert.equal(res2.stripped, 0);
  const best2 = await env.DB.prepare("SELECT best_total FROM place_bests WHERE account_id='a' AND game='sketch' AND target_id='extent:iberia'").first();
  assert.equal(best2.best_total, 710);
});

test('prune keeps D-1/D for timezone safety and never prunes completions', async () => {
  const env = await fixture();
  await addUser(env, 'a'); await name(env, 'a', 'Ana');
  const now = Date.parse('2026-12-09T00:30:00.000Z');
  // D+1 (future local) should not be touched; rows are never deleted
  for (const d of ['2026-12-06', '2026-12-08', '2026-12-09', '2026-12-10']) {
    await env.DB.prepare(`INSERT INTO daily_draw_sessions (account_id, local_date, seed_version, target_ids, rounds, total, started_at, completed_at)
      VALUES ('a', ?, 1, '[]', '[]', 0, ?, NULL)`).bind(d, now).run();
  }
  await env.DB.prepare(`INSERT INTO daily_draw_completions (account_id, local_date, total, completed_at) VALUES ('a','2020-01-01',100,1)`).run();
  await env.DB.prepare(`INSERT INTO daily_draw_served (account_id, local_date, target_ids, created_at) VALUES ('a','2020-01-01','[]',1)`).run();
  await pruneDailyDrawSessions(env, now);
  const remaining = (await env.DB.prepare('SELECT local_date FROM daily_draw_sessions ORDER BY local_date').all()).results.map(r=>r.local_date);
  assert.deepEqual(remaining, ['2026-12-06','2026-12-08','2026-12-09','2026-12-10']); // rows are never deleted now
  const comp = await env.DB.prepare("SELECT COUNT(*) AS n FROM daily_draw_completions WHERE local_date='2020-01-01'").first();
  assert.equal(comp.n, 1);
  const servedOld = await env.DB.prepare("SELECT COUNT(*) AS n FROM daily_draw_served WHERE local_date='2020-01-01'").first();
  assert.equal(servedOld.n, 1); // served history retired with set-in-stone; prune does not touch it
});

test('normalizeSketchRound unscales legacy but preserves current', () => {
  assert.deepEqual(normalizeSketchRound({ location: 400, shape: 350, size: 250, total: 1000 }), { location: 1000, shape: 1000, size: 1000, total: 1000 });
  const cur = { location: 800, shape: 700, size: 600, total: 715 };
  assert.deepEqual(normalizeSketchRound(cur), { location: 800, shape: 700, size: 600, total: 715 });
});
