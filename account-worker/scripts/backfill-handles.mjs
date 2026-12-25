#!/usr/bin/env node
// Handle backfill CLI: a thin wrapper over src/handle-backfill.js.
// Usage: node scripts/backfill-handles.mjs --db <sqlite-path> [--apply]
// Default is a dry run that prints account_id, display_name, proposed handle
// and key for every account that still has no handle. --apply writes them.
// Idempotent: planning skips accounts that already have a handle and the
// statements are INSERT OR IGNORE / guarded UPDATEs, so a re-run (the final
// sweep after rollout) only touches accounts still without one.
import { DatabaseSync } from 'node:sqlite';
import { BACKFILL_SELECT, CLAIMS_SELECT, backfillStatements, planHandleBackfill } from '../src/handle-backfill.js';

const args = process.argv.slice(2);
const dbPathIdx = args.indexOf('--db');
const dbPath = dbPathIdx >= 0 ? args[dbPathIdx + 1] : null;
const apply = args.includes('--apply');

if (!dbPath) {
  console.error('Usage: node scripts/backfill-handles.mjs --db <sqlite-path> [--apply]');
  console.error('Dry run by default; --apply writes the proposed handles.');
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON');

const rows = db.prepare(BACKFILL_SELECT).all();
const claimed = db.prepare(CLAIMS_SELECT).all().map((r) => r.handle_key);
const plan = planHandleBackfill(rows, claimed);

for (const item of plan) {
  console.log([item.accountId, JSON.stringify(item.displayName), `@${item.handle}`, item.key].join('\t'));
}
console.log(`${plan.length} account(s) to backfill (${rows.length} without a handle).`);

if (!apply) {
  console.log('Dry run only (pass --apply to write).');
  db.close();
  process.exit(0);
}

const now = Date.now();
db.exec('BEGIN');
try {
  for (const item of plan) for (const sql of backfillStatements(item, now)) db.exec(sql);
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
const left = db.prepare(BACKFILL_SELECT).all().length;
console.log(`Applied ${plan.length}. Accounts still without a handle: ${left}.`);
db.close();
