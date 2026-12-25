import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { pruneDailyDrawSessions, stripSketchPoints } from '../src/place-bests.js';

// Sean, 2026-12-11: past Sketch drawings are not saved. The daily prune
// strips points and keeps the session row, scores, and components.

class D1Statement {
  constructor(database, sql, values = []) { this.database = database; this.sql = sql; this.values = values; }
  bind(...values) { return new D1Statement(this.database, this.sql, values); }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() { const r = this.database.prepare(this.sql).run(...this.values); return { meta: { changes: Number(r.changes) } }; }
}

function fixture() {
  const database = new DatabaseSync(':memory:');
  database.exec('CREATE TABLE "user" (id TEXT PRIMARY KEY)');
  for (const name of ['0011_daily_draw_sessions.sql', '0013_place_bests_and_draw_retention.sql']) {
    database.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  database.exec("INSERT INTO \"user\" VALUES ('a')");
  return { DB: {
    prepare: (sql) => new D1Statement(database, sql),
    batch: async (statements) => statements.map((statement) => statement.run()),
  } };
}

const TARGETS = ['extent:iberia', 'london', 'paris', 'rome', 'tokyo-japan'];
const ROUND = { slot: 0, points: [[1, 2], [3, 4]], location: 800, shape: 700, size: 600, total: 715 };

async function seed(env, date, completedAt = null) {
  await env.DB.prepare(`INSERT INTO daily_draw_sessions
    (account_id, local_date, seed_version, target_ids, rounds, total, started_at, completed_at)
    VALUES ('a', ?, 1, ?, ?, 715, 1, ?)`)
    .bind(date, JSON.stringify(TARGETS), JSON.stringify([ROUND]), completedAt).run();
}

test('prune strips past points, keeps rows, scores, bests, and completions', async () => {
  const env = fixture();
  const now = Date.parse('2026-12-11T03:00:00.000Z');
  await seed(env, '2026-12-08', 5);
  // Older rows store spaced JSON; the prune must still see their points.
  await env.DB.prepare("UPDATE daily_draw_sessions SET rounds = ? WHERE local_date = '2026-12-08'")
    .bind(JSON.stringify([ROUND], null, 1)).run();
  // Sean, 2026-12-25: drawings are kept two days, so UTC today minus 2 days
  // (2026-12-09) is the first date whose drawings are kept.
  await seed(env, '2026-12-09'); // UTC today minus 2: kept (local yesterday far east/west)
  await seed(env, '2026-12-10'); // UTC yesterday: kept
  await seed(env, '2026-12-11');
  const result = await pruneDailyDrawSessions(env, now);
  assert.deepEqual(result, { cutoff: '2026-12-09', captured: 1, stripped: 1 });

  const rows = (await env.DB.prepare('SELECT local_date, rounds, total FROM daily_draw_sessions ORDER BY local_date').all()).results;
  assert.deepEqual(rows.map((row) => row.local_date), ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
  assert.deepEqual(JSON.parse(rows[0].rounds), [{ ...ROUND, points: [] }]);
  assert.equal(rows[0].total, 715);
  assert.deepEqual(JSON.parse(rows[1].rounds), [ROUND]);
  assert.deepEqual(JSON.parse(rows[2].rounds), [ROUND]);
  assert.deepEqual(JSON.parse(rows[3].rounds), [ROUND]);

  const best = await env.DB.prepare("SELECT best_total, location_score FROM place_bests WHERE target_id = 'extent:iberia'").first();
  assert.deepEqual({ ...best }, { best_total: 715, location_score: 800 });
  const completion = await env.DB.prepare('SELECT total FROM daily_draw_completions').first();
  assert.equal(completion.total, 715);

  assert.equal((await pruneDailyDrawSessions(env, now)).stripped, 0);
});

test('stripSketchPoints touches points only', () => {
  assert.deepEqual(stripSketchPoints([ROUND]), [{ ...ROUND, points: [] }]);
});
