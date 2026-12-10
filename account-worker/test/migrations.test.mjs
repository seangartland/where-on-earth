import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

const migration = (name) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');
const completionIntegrityAssertion = readFileSync(new URL('../check-canonical-completion-integrity.sql', import.meta.url), 'utf8');
const apply = (db, names) => names.forEach((name) => db.exec(migration(name)));

function snapshot(db) {
  return db.prepare('SELECT location_id, answer_lat, answer_lng, country, continent, pool_index FROM daily_locations ORDER BY pool_index').all();
}

for (const [name, setup] of [
  ['fresh schema', () => {}],
  ['production-shaped schema', (db) => db.exec(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
    VALUES ('existing', 'Existing', 'existing@example.test', 1, 1, 1)`)],
]) {
  test(`0004 through 0008 re-run without changing the immutable seed on ${name}`, () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    apply(db, ['0001_init.sql', '0003_friends.sql']);
    setup(db);
    apply(db, ['0004_daily_trust.sql', '0005_traveler_progression.sql', '0006_achievement_community.sql', '0007_progression_integrity.sql', '0008_referral_credits.sql']);
    const first = snapshot(db);
    assert.equal(first.length, 803);
    apply(db, ['0004_daily_trust.sql', '0005_traveler_progression.sql', '0006_achievement_community.sql', '0007_progression_integrity.sql', '0008_referral_credits.sql']);
    assert.deepEqual(snapshot(db), first);
  });
}

test('0011 Daily Draw sessions migration is idempotent', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  apply(db, ['0001_init.sql', '0011_daily_draw_sessions.sql', '0011_daily_draw_sessions.sql']);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'daily_draw_sessions'").get().name, 'daily_draw_sessions');
});

test('0014 canonical Sketch days migration is idempotent', () => {
  const db = new DatabaseSync(':memory:');
  apply(db, ['0014_daily_draw_canonical_days.sql', '0014_daily_draw_canonical_days.sql']);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'daily_draw_canonical_days'").get().name, 'daily_draw_canonical_days');
});

test('0012 flagship config migration is idempotent and rejects an unknown game id', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  apply(db, ['0001_init.sql', '0012_flagship_config.sql', '0012_flagship_config.sql']);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'flagship_config'").get().name, 'flagship_config');
  assert.throws(() => db.exec(`INSERT INTO flagship_config (id, flagship, evaluated_date, pin_sessions, sketch_sessions, updated_at)
    VALUES ('current', 'kayak', '2026-12-14', 0, 0, 1)`));
});

test('schema rejects orphan, non-five-round, and moved canonical completions', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  apply(db, ['0001_init.sql', '0003_friends.sql', '0004_daily_trust.sql', '0007_progression_integrity.sql']);
  db.exec(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
    VALUES ('a', 'A', 'a@example.test', 1, 1, 1),
           ('b', 'B', 'b@example.test', 1, 1, 1)`);
  assert.throws(() => db.exec(`INSERT INTO canonical_daily_completions
    (account_id, daily_date, total_score, completed_at) VALUES ('a', '2026-10-01', 0, 1)`), /requires slots/);
  const locations = db.prepare('SELECT location_id, country, continent FROM daily_locations ORDER BY pool_index LIMIT 5').all();
  for (let slot = 0; slot < 5; slot += 1) db.prepare(`INSERT INTO canonical_daily_rounds
    (account_id, daily_date, slot, location_id, guess_lat, guess_lng, distance_km, score, country, continent, submitted_at)
    VALUES (?, '2026-10-01', ?, ?, 0, 0, 0, 1000, ?, ?, 1)`).run('a', slot, locations[slot].location_id, locations[slot].country, locations[slot].continent);
  db.exec(`INSERT INTO canonical_daily_completions
    (account_id, daily_date, total_score, completed_at) VALUES ('a', '2026-10-01', 5000, 1)`);
  assert.throws(() => db.exec(`DELETE FROM canonical_daily_rounds WHERE account_id = 'a' AND daily_date = '2026-10-01' AND slot = 0`), /cannot remove/);
  assert.throws(() => db.exec(`UPDATE canonical_daily_completions SET account_id = 'b'
    WHERE account_id = 'a' AND daily_date = '2026-10-01'`), /cannot move/);
  assert.throws(() => db.exec(`UPDATE canonical_daily_completions SET daily_date = '2026-10-02'
    WHERE account_id = 'a' AND daily_date = '2026-10-01'`), /cannot move/);
  assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM canonical_daily_rounds
    WHERE account_id = 'a' AND daily_date = '2026-10-01'`).get().count, 5);
  assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM canonical_daily_completions
    WHERE account_id = 'a' AND daily_date = '2026-10-01'`).get().count, 1);
  assert.deepEqual(db.prepare(completionIntegrityAssertion).all(), []);
});
