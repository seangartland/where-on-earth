// End-to-end Sketch save: the real client save path (daily-draw.js, api.js,
// session.js) against the real worker handler (account-worker friends.js)
// on an in-memory D1. The harness that cleared the 2026-12-06 fix posted a
// hand-built payload; this one lets the client build every request itself,
// starting from a signed-in device and an empty server, which is exactly the
// state every first save of a day starts from.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { getCanonicalDrawTargets, handleFriends } from '../account-worker/src/friends.js';

// The client config reads the page URL at import time.
globalThis.location ??= new URL('https://where-on.earth/');
const { ACCOUNT_KEY } = await import('../src/core/config.js');
const { localDateKey } = await import('../src/core/format.js');
const {
  openDailySketch, fetchSketchSession, saveDailyDrawSession, drawRoundPoints, normalizeDrawing,
  readSketchLastSave, sketchState,
} = await import('../src/modes/daily-draw.js');

class D1Statement {
  constructor(database, sql, values = []) { this.database = database; this.sql = sql; this.values = values; }
  bind(...values) { return new D1Statement(this.database, this.sql, values); }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() { return { meta: { changes: Number(this.database.prepare(this.sql).run(...this.values).changes) } }; }
}

class LocalD1 {
  constructor() { this.database = new DatabaseSync(':memory:'); }
  prepare(sql) { return new D1Statement(this.database, sql); }
  async exec(sql) { this.database.exec(sql); }
  async batch(statements) { return statements.map((statement) => statement.run()); }
}

const MIGRATIONS = ['0001_init.sql', '0002_auth_exchange.sql', '0003_friends.sql', '0004_daily_trust.sql',
  '0005_traveler_progression.sql', '0006_achievement_community.sql', '0007_progression_integrity.sql',
  '0008_referral_credits.sql', '0009_transfer_codes.sql', '0010_draw_ink.sql', '0011_daily_draw_sessions.sql',
  '0012_flagship_config.sql', '0013_place_bests_and_draw_retention.sql', '0014_daily_draw_canonical_days.sql',
  '0015_top_friends.sql', '0016_personal_invites.sql'];
const TOKEN = 'tokenForTheSketchSaveE2E';
const USER = 'sketch-player';
const DRAW_TARGETS_URL = 'https://draw-targets.test/draw-targets.json';

const auth = { api: { getSession: async ({ headers }) => (
  headers.get('authorization') === `Bearer ${TOKEN}` ? { user: { id: USER } } : null) } };

const targets = [
  ...Array.from({ length: 30 }, (_, index) => ({ id: `country:Country ${index}`, source: 'country', eligible: true })),
  ...Array.from({ length: 10 }, (_, index) => ({ id: `extent:lake-${index}`, source: 'extent', eligible: true })),
];

async function signedInDevice({ token = TOKEN, expiresAt = Date.now() + 86400000 } = {}) {
  const DB = new LocalD1();
  for (const name of MIGRATIONS) await DB.exec(readFileSync(new URL(`../account-worker/migrations/${name}`, import.meta.url), 'utf8'));
  const now = Date.now();
  await DB.prepare(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)`)
    .bind(USER, 'Player', 'player@example.test', now, now).run();
  const store = new Map([[ACCOUNT_KEY, JSON.stringify({ _v: 1, sessionToken: token, expiresAt })]]);
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    if (url === DRAW_TARGETS_URL) return new Response(JSON.stringify({ targets }));
    const request = new Request(url, init);
    requests.push({ method: request.method, path: new URL(url).pathname });
    if (new URL(url).pathname === '/v1/daily/draw/canonical') {
      return getCanonicalDrawTargets(request, { DB, DRAW_TARGETS_URL });
    }
    return handleFriends(request, { DB }, auth);
  };
  const row = (date) => DB.prepare('SELECT * FROM daily_draw_sessions WHERE account_id = ? AND local_date = ?').bind(USER, date).first();
  return { row, requests };
}

// openDailySketch saves before it hands off to the DOM-bound draw mode, which
// cannot start under node; only that hand-off is allowed to fail here.
async function openUntilDrawMode(date) {
  await openDailySketch({ date, targets }).catch(() => {});
}

function roundRecord(slot) {
  const drawing = [[2.123, 48.857], [2.5, 48.9], [2.2, 49.1], [2.123, 48.857]];
  return { slot, points: normalizeDrawing(drawing), ...drawRoundPoints({ proximity: 0.81, shape: 0.62, size: 0.47 }) };
}

test('a signed-in first open with an empty server reads as no session, not the response wrapper', async () => {
  await signedInDevice();
  assert.equal(await fetchSketchSession(localDateKey()), null);
});

test('a signed-in Sketch day lands on the server from open through completion', async () => {
  const date = localDateKey();
  const { row } = await signedInDevice();
  await openUntilDrawMode(date);
  const opened = row(date);
  assert.ok(opened, 'opening Sketch while signed in creates the server row');
  assert.equal(opened.seed_version, 1);
  assert.equal(JSON.parse(opened.target_ids).length, 5);

  let session = await fetchSketchSession(date);
  assert.equal(session.date, date);
  for (let slot = 0; slot < 5; slot++) {
    session = await saveDailyDrawSession({ ...session, rounds: [...(session.rounds || []), roundRecord(slot)] });
  }
  const completed = row(date);
  assert.equal(JSON.parse(completed.rounds).length, 5);
  assert.ok(completed.completed_at, 'five saved rounds complete the server session');
  assert.equal(session.syncPending, undefined);
  assert.equal(readSketchLastSave(date).outcome, 'saved');
});

test('a rejected save leaves a last-save trace for the current Sketch session', async () => {
  const date = localDateKey();
  await signedInDevice({ token: 'tokenTheWorkerDoesNotKnow' });
  await openUntilDrawMode(date);
  const lastSave = readSketchLastSave(date);
  assert.equal(lastSave.outcome, 'failed');
  assert.equal(lastSave.note, 'UNAUTHORIZED 401');
  const session = await fetchSketchSession(date);
  assert.deepEqual(sketchState(session, lastSave), { kind: 'new', rounds: 0, total: 0, deviceOnly: true, saveNote: 'UNAUTHORIZED 401' });
});

test('a save skipped for want of a token records a Sketch save trace', async () => {
  const date = localDateKey();
  await signedInDevice();
  globalThis.localStorage.removeItem(ACCOUNT_KEY);
  await openUntilDrawMode(date);
  assert.equal(readSketchLastSave(date).note, 'not signed in');
});
