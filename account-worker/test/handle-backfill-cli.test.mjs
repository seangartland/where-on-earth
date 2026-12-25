import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS = ['0001_init.sql', '0002_auth_exchange.sql', '0003_friends.sql', '0004_daily_trust.sql', '0005_traveler_progression.sql',
  '0006_achievement_community.sql', '0007_progression_integrity.sql', '0008_referral_credits.sql', '0010_draw_ink.sql',
  '0011_daily_draw_sessions.sql', '0012_flagship_config.sql', '0013_place_bests_and_draw_retention.sql', '0014_daily_draw_canonical_days.sql',
  '0015_top_friends.sql', '0016_personal_invites.sql', '0017_daily_pin_canonical_days.sql', '0018_unique_handles.sql'];
const script = new URL('../scripts/backfill-handles.mjs', import.meta.url).pathname;

function seedDb() {
  const path = join(mkdtempSync(join(tmpdir(), 'handle-cli-')), 'db.sqlite');
  const db = new DatabaseSync(path);
  for (const name of MIGRATIONS) db.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  const add = (id, name, createdAt) => {
    db.prepare('INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').run(id, id, `${id}@example.test`, createdAt, createdAt);
    db.prepare('INSERT INTO profiles (account_id, display_name, share_pins, updated_at) VALUES (?, ?, 1, ?)').run(id, name, createdAt);
  };
  add('u1', 'Sean', 1000);
  add('u2', 'Sean', 2000);
  add('u3', 'Ana', 3000);
  db.close();
  return path;
}

const run = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const handles = (path) => {
  const db = new DatabaseSync(path);
  const rows = db.prepare('SELECT account_id, handle, handle_key FROM profiles ORDER BY account_id').all().map((r) => ({ ...r }));
  db.close();
  return rows;
};

test('backfill CLI dry run prints the plan and writes nothing', () => {
  const path = seedDb();
  const out = run('--db', path);
  assert.match(out, /u1\t"Sean"\t@sean\tsean/);
  assert.match(out, /u2\t"Sean"\t@sean2\tsean2/);
  assert.match(out, /u3\t"Ana"\t@ana\tana/);
  assert.match(out, /Dry run only/);
  assert.ok(handles(path).every((r) => r.handle === null));
});

test('backfill CLI apply writes handles and a re-run is a no-op', () => {
  const path = seedDb();
  assert.match(run('--db', path, '--apply'), /Applied 3\. Accounts still without a handle: 0\./);
  const first = handles(path);
  assert.deepEqual(first.map((r) => r.handle), ['sean', 'sean2', 'ana']);
  assert.match(run('--db', path, '--apply'), /Applied 0\./);
  assert.deepEqual(handles(path), first);
});

test('backfill CLI without --db explains usage and exits non-zero', () => {
  assert.throws(() => execFileSync(process.execPath, [script], { encoding: 'utf8', stdio: 'pipe' }), /Usage/);
});
