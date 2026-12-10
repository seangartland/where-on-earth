#!/usr/bin/env node
// Idempotent backfill: seed place_bests, daily_draw_completions, and
// daily_draw_served from existing canonical Pin rounds and stored Sketch
// sessions. Run once after migration 0013, before enabling the prune.
// Usage (local D1 / wrangler): node scripts/backfill-place-bests.mjs --db <path-to-sqlite>
// or adapt the D1 binding for a worker route. Default: prints SQL plan only.
import { DatabaseSync } from 'node:sqlite';
import { normalizeSketchRound } from '../src/place-bests.js';

const args = process.argv.slice(2);
const dbPathIdx = args.indexOf('--db');
const dbPath = dbPathIdx >= 0 ? args[dbPathIdx + 1] : null;
const apply = args.includes('--apply');

if (!dbPath) {
  console.log('Backfill (dry-run). Provide --db <sqlite-path> [--apply] to execute.');
  console.log('Steps:');
  console.log(' 1. INSERT OR IGNORE pin bests from canonical_daily_rounds (best per account/location, tie=earliest).');
  console.log(' 2. For each daily_draw_session: INSERT OR IGNORE daily_draw_served + daily_draw_completions; upsert sketch place_bests (strictly-greater).');
  process.exit(0);
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON');
const now = Date.now();

const pin = db.prepare(`
  WITH ranked AS (
    SELECT account_id, location_id, score, distance_km, daily_date, slot,
           ROW_NUMBER() OVER (
             PARTITION BY account_id, location_id
             ORDER BY score DESC, submitted_at ASC, daily_date ASC, slot ASC
           ) AS rn
    FROM canonical_daily_rounds
  )
  SELECT account_id, location_id, score, distance_km, daily_date, slot FROM ranked WHERE rn = 1
`).all();

const insertPin = db.prepare(`INSERT INTO place_bests
  (account_id, game, target_id, best_total, distance_km, achieved_date, source_round, updated_at)
  VALUES (?, 'pin', ?, ?, ?, ?, ?, ?)
  ON CONFLICT (account_id, game, target_id) DO UPDATE SET
    best_total = excluded.best_total, distance_km = excluded.distance_km,
    achieved_date = excluded.achieved_date, source_round = excluded.source_round, updated_at = excluded.updated_at
  WHERE excluded.best_total > place_bests.best_total`);
const insertServed = db.prepare(`INSERT OR IGNORE INTO daily_draw_served (account_id, local_date, target_ids, created_at) VALUES (?, ?, ?, ?)`);
const insertCompletion = db.prepare(`INSERT OR IGNORE INTO daily_draw_completions (account_id, local_date, total, completed_at) VALUES (?, ?, ?, ?)`);
const insertSketch = db.prepare(`INSERT INTO place_bests
  (account_id, game, target_id, best_total, location_score, shape_score, size_score, achieved_date, source_round, updated_at)
  VALUES (?, 'sketch', ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (account_id, game, target_id) DO UPDATE SET
    best_total = excluded.best_total, location_score = excluded.location_score, shape_score = excluded.shape_score, size_score = excluded.size_score,
    achieved_date = excluded.achieved_date, source_round = excluded.source_round, updated_at = excluded.updated_at
  WHERE excluded.best_total > place_bests.best_total`);

const sessions = db.prepare(`SELECT account_id, local_date, target_ids, rounds, total, completed_at FROM daily_draw_sessions ORDER BY local_date, account_id`).all();

console.log(`pin candidates: ${pin.length}`);
console.log(`sketch sessions: ${sessions.length}`);
if (!apply) { console.log('Dry-run only (pass --apply to write).'); process.exit(0); }

let pinWrites = 0; let sketchWrites = 0;
const tx = db.transaction(() => {
  for (const row of pin) {
    const info = insertPin.run(row.account_id, row.location_id, row.score, row.distance_km, row.daily_date, `pin:${row.daily_date}:${row.slot}`, now);
    pinWrites += Number(info.changes);
  }
  for (const row of sessions) {
    insertServed.run(row.account_id, row.local_date, row.target_ids, now);
    if (row.completed_at) insertCompletion.run(row.account_id, row.local_date, row.total ?? 0, row.completed_at);
    let targets = []; let rounds = [];
    try { targets = JSON.parse(row.target_ids); } catch {}
    try { rounds = JSON.parse(row.rounds); } catch {}
    for (const round of rounds) {
      const targetId = targets[round?.slot];
      if (!targetId) continue;
      const n = normalizeSketchRound(round);
      const info = insertSketch.run(row.account_id, targetId, n.total, n.location, n.shape, n.size, row.local_date, `sketch:${row.local_date}:${round.slot}`, now);
      sketchWrites += Number(info.changes);
    }
  }
});
tx();
console.log(`applied: pin upserts=${pinWrites} sketch upserts=${sketchWrites}`);
