import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { handleFriends } from '../src/friends.js';
import { pruneCutoffDate } from '../src/place-bests.js';
import {
  exactDistanceKm, recoverDistanceKm, renderSql, rescoreDatabase, rescoreRound,
} from '../scripts/rescore-sketch-v2.mjs';
import { proximityScore, totalDrawScore } from '../../src/game/draw-scoring.js';

const migration = (name) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');
const square = (lng, lat, half) => [[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half]];
const AREA = 3534;
const TARGETS = new Map([
  ['extent:cornwall', { areaKm2: AREA, silhouette: square(-4.8, 50.4, 0.3) }],
  ['country:Russia', { areaKm2: 17000000, silhouette: square(90, 60, 30) }],
]);
const v1Loc = (km, area = AREA) => Math.round(1000 * proximityScore(km, area, 1));
const v2Loc = (km, area = AREA) => Math.round(1000 * proximityScore(km, area, 2));

function rescoreDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE "user" (id TEXT PRIMARY KEY)');
  for (const name of ['0011_daily_draw_sessions.sql', '0013_place_bests_and_draw_retention.sql', '0020_sketch_score_version.sql']) db.exec(migration(name));
  db.exec("INSERT INTO \"user\" VALUES ('a'), ('b')");
  return db;
}
function seedSession(db, account, date, targetIds, rounds, completedAt = 5) {
  const total = rounds.reduce((sum, round) => sum + round.total, 0);
  db.prepare(`INSERT INTO daily_draw_sessions (account_id, local_date, seed_version, target_ids, rounds, total, started_at, completed_at)
    VALUES (?, ?, 1, ?, ?, ?, 1, ?)`).run(account, date, JSON.stringify(targetIds), JSON.stringify(rounds), total, completedAt);
  if (completedAt) db.prepare('INSERT INTO daily_draw_completions (account_id, local_date, total, completed_at) VALUES (?, ?, ?, ?)').run(account, date, total, completedAt);
}
function seedBest(db, account, targetId, round, date, slot) {
  db.prepare(`INSERT INTO place_bests (account_id, game, target_id, best_total, location_score, shape_score, size_score, achieved_date, source_round, updated_at)
    VALUES (?, 'sketch', ?, ?, ?, ?, ?, ?, ?, 1)`).run(account, targetId, round.total, round.location, round.shape, round.size, date, `sketch:${date}:${slot}`);
}
const IDS = ['extent:cornwall', 'country:Russia', 'x3', 'x4', 'x5'];
const v1Round = (slot, km, shape, size, points = [], area = AREA) => {
  const location = v1Loc(km, area);
  return { slot, points, location, shape, size, total: totalDrawScore(size / 1000, shape / 1000, location / 1000) };
};

test('the one retention function governs the cutoff and is now two days', () => {
  assert.equal(pruneCutoffDate(Date.parse('2026-12-25T03:00:00Z')), '2026-12-23');
  assert.equal(pruneCutoffDate(Date.parse('2026-12-25T23:59:00Z')), '2026-12-23');
});

test('recoverDistanceKm inverts the v1 curve and v2 from it is close to the true v2', () => {
  for (const km of [5, 60, 150, 480, 1000, 2531, 6000]) {
    const back = recoverDistanceKm(v1Loc(km), AREA);
    // Recovered v2 Location stays within 10 of the true v2 Location (Opus: about +-10).
    assert.ok(Math.abs(v2Loc(back) - v2Loc(km)) <= 10, `${km} km: ${v2Loc(back)} vs ${v2Loc(km)}`);
  }
  assert.equal(recoverDistanceKm(1000, AREA), 0);
});

test('exact path: stored geometry reproduces the old Location, then v2 is exact', () => {
  const target = TARGETS.get('extent:cornwall');
  const points = square(-1.8, 51.9, 0.3);
  const km = exactDistanceKm(points, target.silhouette);
  const stored = v1Round(0, km, 625, 295, points);
  const result = rescoreRound(stored, target);
  assert.equal(result.status, 'exact');
  assert.equal(result.round.location, v2Loc(km));
  assert.equal(result.round.shape, 625);
  assert.equal(result.round.size, 295);
  assert.equal(result.round.total, totalDrawScore(0.295, 0.625, v2Loc(km) / 1000));
  assert.equal(result.round.scoreVersion, 2);
  assert.equal(result.round.v1Total, stored.total);
  assert.equal(result.round.v1Location, stored.location);
  assert.equal(result.round.rescore, 'exact');
});

test('geometry that disagrees with the stored Location falls back to approx, not a wrong exact', () => {
  const target = TARGETS.get('extent:cornwall');
  const stored = v1Round(0, 480, 500, 800, square(-4.8, 50.4, 0.3)); // points say 0 km, Location says 480 km
  assert.equal(rescoreRound(stored, target).status, 'rescored_approx');
});

test('approx path: pruned drawing, distance recovered from the old Location', () => {
  const stored = v1Round(1, 480, 510, 850); // Meg-like, no points
  const result = rescoreRound(stored, TARGETS.get('extent:cornwall'));
  assert.equal(result.status, 'rescored_approx');
  assert.ok(Math.abs(result.round.location - 450) <= 10);
  assert.ok(Math.abs(result.round.total - 548) <= 6);
  assert.equal(result.round.rescore, 'rescored_approx');
});

test('unknown target or a round already at v2 is left alone', () => {
  assert.equal(rescoreRound(v1Round(0, 100, 500, 500), null), null);
  assert.equal(rescoreRound({ ...v1Round(0, 100, 500, 500), scoreVersion: 2 }, TARGETS.get('extent:cornwall')), null);
});

test('rescoreDatabase: dry run writes nothing, apply rewrites sessions, completions and bests, rerun is a no-op', () => {
  const db = rescoreDb();
  const target = TARGETS.get('extent:cornwall');
  const exactPoints = square(-1.8, 51.9, 0.3);
  const exactKm = exactDistanceKm(exactPoints, target.silhouette);
  const dayOne = [v1Round(0, 480, 510, 850), v1Round(1, 100, 700, 700, [], 17000000)];
  const dayTwo = [v1Round(0, exactKm, 900, 900, exactPoints)];
  seedSession(db, 'a', '2026-12-10', IDS, dayOne);
  seedSession(db, 'a', '2026-12-24', IDS, dayTwo);
  seedBest(db, 'a', 'extent:cornwall', dayOne[0], '2026-12-10', 0);
  const before = JSON.stringify(db.prepare('SELECT * FROM daily_draw_sessions ORDER BY local_date').all());

  const dry = rescoreDatabase(db, TARGETS, { apply: false });
  assert.equal(dry.rounds, 3);
  assert.equal(dry.exact, 1);
  assert.equal(dry.approx, 2);
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM daily_draw_sessions ORDER BY local_date').all()), before);

  const applied = rescoreDatabase(db, TARGETS, { apply: true, now: 99 });
  assert.equal(applied.sessionsChanged, 2);
  const sessions = db.prepare('SELECT local_date, rounds, total FROM daily_draw_sessions ORDER BY local_date').all();
  const rounds = sessions.map((row) => JSON.parse(row.rounds));
  assert.ok(rounds.flat().every((round) => round.scoreVersion === 2 && Number.isInteger(round.v1Total)));
  assert.equal(sessions[0].total, rounds[0].reduce((sum, round) => sum + round.total, 0));
  assert.equal(db.prepare("SELECT total FROM daily_draw_completions WHERE local_date = '2026-12-10'").get().total, sessions[0].total);
  assert.equal(rounds[1][0].rescore, 'exact');

  const best = db.prepare("SELECT * FROM place_bests WHERE target_id = 'extent:cornwall'").get();
  // Cornwall: the Dec 24 exact round beats the Dec 10 approx round under v2.
  assert.equal(best.score_version, 2);
  assert.equal(best.best_total, rounds[1][0].total);
  assert.equal(best.achieved_date, '2026-12-24');
  assert.equal(best.source_round, 'sketch:2026-12-24:0');
  assert.equal(best.rescored_source, 'sketch:2026-12-24:0');
  assert.equal(best.v1_best_total, dayOne[0].total);
  assert.equal(best.rescore_status, 'exact');

  const again = rescoreDatabase(db, TARGETS, { apply: true, now: 100 });
  assert.equal(again.sessionsChanged, 0);
  assert.equal(again.exact + again.approx, 0);
  assert.equal(db.prepare("SELECT updated_at FROM place_bests WHERE target_id = 'extent:cornwall'").get().updated_at, 99);
});

test('the emitted SQL script yields the same database as the direct apply (the D1 path)', () => {
  const build = () => {
    const db = rescoreDb();
    const dayOne = [v1Round(0, 480, 510, 850), v1Round(1, 100, 700, 700, [], 17000000)];
    seedSession(db, 'a', '2026-12-10', IDS, dayOne);
    seedBest(db, 'a', 'extent:cornwall', dayOne[0], '2026-12-10', 0);
    seedBest(db, 'b', "extent:o'brien", dayOne[0], '2026-11-01', 3); // quote in an id, no session
    return db;
  };
  const direct = build();
  const writes = [];
  rescoreDatabase(direct, TARGETS, { apply: true, now: 7, writes });
  const viaSql = build();
  rescoreDatabase(viaSql, TARGETS, { apply: false, now: 7, writes: [] });
  const emitted = [];
  rescoreDatabase(viaSql, TARGETS, { apply: false, now: 7, writes: emitted });
  viaSql.exec(renderSql(emitted));
  const dump = (db) => JSON.stringify([
    db.prepare('SELECT * FROM daily_draw_sessions ORDER BY account_id, local_date').all(),
    db.prepare('SELECT * FROM daily_draw_completions ORDER BY account_id, local_date').all(),
    db.prepare('SELECT * FROM place_bests ORDER BY account_id, target_id').all(),
  ]);
  assert.equal(dump(viaSql), dump(direct));
  assert.ok(writes.length > 0 && !renderSql(writes).includes('?'));
});

test('a best whose session row no longer exists is rescored from the best row, marked approx', () => {
  const db = rescoreDb();
  const orphan = v1Round(2, 480, 510, 850);
  seedBest(db, 'b', 'extent:cornwall', orphan, '2026-11-20', 2);
  const report = rescoreDatabase(db, TARGETS, { apply: true });
  assert.equal(report.bestsFromBestRowOnly, 1);
  const best = db.prepare("SELECT * FROM place_bests WHERE account_id = 'b'").get();
  assert.equal(best.score_version, 2);
  assert.equal(best.rescore_status, 'rescored_approx');
  assert.equal(best.v1_best_total, orphan.total);
  assert.ok(best.best_total < orphan.total);
});

test('rounds on an unknown target stay v1 and are counted as unresolved', () => {
  const db = rescoreDb();
  seedSession(db, 'a', '2026-12-10', IDS, [v1Round(2, 100, 500, 500)]);
  const report = rescoreDatabase(db, TARGETS, { apply: true });
  assert.equal(report.unresolved, 1);
  assert.deepEqual(report.unresolvedTargets, ['x3']);
  assert.equal(JSON.parse(db.prepare('SELECT rounds FROM daily_draw_sessions').get().rounds)[0].scoreVersion, undefined);
});

// Worker round trip through the real route.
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
async function workerEnv() {
  const DB = new LocalD1();
  for (const name of ['0001_init.sql','0002_auth_exchange.sql','0003_friends.sql','0004_daily_trust.sql','0005_traveler_progression.sql','0006_achievement_community.sql','0007_progression_integrity.sql','0008_referral_credits.sql','0010_draw_ink.sql','0011_daily_draw_sessions.sql','0012_flagship_config.sql','0013_place_bests_and_draw_retention.sql','0014_daily_draw_canonical_days.sql','0015_top_friends.sql','0017_daily_pin_canonical_days.sql','0018_unique_handles.sql']) {
    await DB.exec(migration(name));
  }
  const now = Date.now();
  await DB.prepare('INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('a', 'a', 'a@example.test', now, now).run();
  return { DB };
}
async function call(env, method, path, input) {
  if (method === 'POST' && path === '/v1/daily/draw/session' && input?.date && Array.isArray(input.targetIds)) {
    await env.DB.prepare('INSERT OR IGNORE INTO daily_draw_canonical_days (local_date, target_ids, created_at) VALUES (?, ?, ?)')
      .bind(input.date, JSON.stringify(input.targetIds), Date.now()).run();
  }
  const headers = new Headers({ 'x-test-user': 'a' });
  if (input !== undefined) headers.set('content-type', 'application/json');
  const response = await handleFriends(new Request(`https://worker.test${path}`, { method, headers, body: input === undefined ? undefined : JSON.stringify(input) }), env, auth);
  return { status: response.status, body: await response.json() };
}

test('worker keeps the version stamp through save and read, and an older-version copy cannot replace a newer round', async () => {
  const env = await workerEnv();
  await call(env, 'POST', '/v1/friends/profile', { displayName: 'Ana' });
  const date = new Date().toISOString().slice(0, 10);
  const targets = ['extent:iberia', 'london', 'paris', 'rome', 'tokyo-japan'];
  const v2 = { slot: 0, points: [[1, 2]], location: 800, shape: 700, size: 600, total: 715, scoreVersion: 2 };
  const saved = await call(env, 'POST', '/v1/daily/draw/session', { date, seedVersion: 1, targetIds: targets, rounds: [v2] });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.session.rounds[0].scoreVersion, 2);
  const read = await call(env, 'GET', `/v1/daily/draw/session?date=${date}`);
  assert.equal(read.body.session.rounds[0].scoreVersion, 2);

  // An unstamped round (a stale device, version 1) for the same slot does not replace the v2 round.
  const stale = { slot: 0, points: [[1, 2]], location: 990, shape: 700, size: 600, total: 790 };
  const after = await call(env, 'POST', '/v1/daily/draw/session', { date, seedVersion: 1, targetIds: targets, rounds: [stale] });
  assert.equal(after.body.session.rounds[0].total, 715);
  assert.equal(after.body.session.rounds[0].scoreVersion, 2);

  // A round with no stamp stays unstamped (reads as 1).
  const slotOne = { slot: 1, points: [[1, 2]], location: 500, shape: 500, size: 500, total: 500 };
  const plain = await call(env, 'POST', '/v1/daily/draw/session', { date, seedVersion: 1, targetIds: targets, rounds: [slotOne] });
  assert.equal(plain.body.session.rounds[1].scoreVersion, undefined);
});
