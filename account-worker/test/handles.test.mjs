// Worker tests for unique handles. NOTE: this file belongs in test/ (it is a
// sibling of src/, so the only change needed on a move is the './' imports
// becoming '../src/'); the build sandbox refused new files under test/.
// Run: node --test --test-concurrency=1 src/handles.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { handleFriends } from '../src/friends.js';
import { claimHandle, ensureHandle, lookupByHandle, suggestHandles } from '../src/handles.js';
import { BACKFILL_SELECT, CLAIMS_SELECT, backfillStatements, planHandleBackfill } from '../src/handle-backfill.js';
import {
  acceptableDisplayName, canonicalizeHandle, claimableHandle, deriveBase, handleCandidates, handleKey,
  sanitizeDisplayName, validateHandle,
} from '../src/handle-rules.js';
import { displayNameBlocked, handleKeyBlocked, isBarredHandleKey, isReservedHandleKey } from '../src/reserved-handles.js';

const DAY = 24 * 60 * 60 * 1000;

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
    try {
      const results = statements.map((statement) => statement.run());
      this.database.exec('COMMIT');
      return results;
    } catch (error) { this.database.exec('ROLLBACK'); throw error; }
  }
}

const MIGRATIONS = ['0001_init.sql', '0002_auth_exchange.sql', '0003_friends.sql', '0004_daily_trust.sql', '0005_traveler_progression.sql',
  '0006_achievement_community.sql', '0007_progression_integrity.sql', '0008_referral_credits.sql', '0010_draw_ink.sql',
  '0011_daily_draw_sessions.sql', '0012_flagship_config.sql', '0013_place_bests_and_draw_retention.sql', '0014_daily_draw_canonical_days.sql',
  '0015_top_friends.sql', '0016_personal_invites.sql', '0017_daily_pin_canonical_days.sql'];
const sql = (name) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');

const auth = { api: { getSession: async ({ headers }) => { const id = headers.get('x-test-user'); return id ? { user: { id } } : null; } } };

// withHandles false leaves the DB at the pre-0018 schema, for the migration test.
async function fixture({ withHandles = true } = {}) {
  const DB = new LocalD1();
  for (const name of MIGRATIONS) await DB.exec(sql(name));
  if (withHandles) await DB.exec(sql('0018_unique_handles.sql'));
  return { DB };
}

async function addUser(env, id, displayName = null, createdAt = Date.now()) {
  await env.DB.prepare('INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)')
    .bind(id, id, `${id}@example.test`, createdAt, createdAt).run();
  await env.DB.prepare('INSERT INTO profiles (account_id, display_name, share_pins, updated_at) VALUES (?, ?, 1, ?)')
    .bind(id, displayName, createdAt).run();
}

async function call(env, id, method, path, input) {
  const headers = new Headers();
  if (id) headers.set('x-test-user', id);
  if (input !== undefined) headers.set('content-type', 'application/json');
  const response = await handleFriends(new Request(`https://worker.test${path}`, {
    method, headers, body: method === 'GET' || input === undefined ? undefined : JSON.stringify(input),
  }), env, auth);
  return { status: response.status, body: await response.json() };
}
const post = (env, id, path, input = {}) => call(env, id, 'POST', path, input);
const get = (env, id, path) => call(env, id, 'GET', path);
const row = (env, id) => env.DB.prepare('SELECT handle, handle_key, handle_changed_at FROM profiles WHERE account_id = ?').bind(id).first();
const claim = (env, key) => env.DB.prepare('SELECT * FROM handle_claims WHERE handle_key = ?').bind(key).first();

// ---------------------------------------------------------------- rules

test('canonicalize trims, drops one leading @, lowercases ASCII only', () => {
  assert.equal(canonicalizeHandle('  @Sean '), 'sean');
  assert.equal(canonicalizeHandle('@@sean'), '@sean');
  assert.equal(canonicalizeHandle('SeÁn'), 'seÁn');
  assert.equal(canonicalizeHandle(42), '');
});

test('handle key folds underscores, 0 to o and 1 to l', () => {
  for (const same of ['sean', 'se_an', 's_e_a_n', 'sea_n']) assert.equal(handleKey(same), 'sean');
  assert.equal(handleKey('b0b'), 'bob');
  assert.equal(handleKey('al1ce'), 'allce');
  assert.equal(handleKey('a_1_0'), 'alo');
});

test('validateHandle: shape, length, start letter, underscores', () => {
  for (const good of ['sean', 'a_bc', 'sea_n', 'a2c', 'x'.repeat(20)]) assert.equal(validateHandle(good).ok, true, good);
  assert.deepEqual(validateHandle('Sean'), { ok: false, reason: 'chars' });
  assert.deepEqual(validateHandle('se an'), { ok: false, reason: 'chars' });
  assert.deepEqual(validateHandle('seán'), { ok: false, reason: 'chars' });
  assert.deepEqual(validateHandle('ab'), { ok: false, reason: 'length' });
  assert.deepEqual(validateHandle('x'.repeat(21)), { ok: false, reason: 'length' });
  assert.deepEqual(validateHandle('1sean'), { ok: false, reason: 'start_letter' });
  assert.deepEqual(validateHandle('_sean'), { ok: false, reason: 'start_letter' });
  assert.deepEqual(validateHandle('se__an'), { ok: false, reason: 'underscore' });
  assert.deepEqual(validateHandle('sean_'), { ok: false, reason: 'underscore' });
  assert.deepEqual(validateHandle('a_0_'), { ok: false, reason: 'underscore' });
});

test('derivation: the four designed examples collapse to sean', () => {
  assert.equal(deriveBase('sean'), 'sean');
  assert.equal(deriveBase('Sean '), 'sean');
  assert.equal(deriveBase('Seán'), 'sean');
  assert.equal(deriveBase('s e a n'), 'sean');
  assert.equal(deriveBase('Anne-Marie O.'), 'annemarieo');
  assert.equal(deriveBase('日本語'), '');
  assert.equal(deriveBase('A'.repeat(30)).length, 20);
});

test('candidates: derived, suffixes 2 to 9, random suffix, then generated player handles; always claimable', () => {
  const list = handleCandidates('Sean', () => 4);
  assert.deepEqual(list.slice(0, 9), ['sean', 'sean2', 'sean3', 'sean4', 'sean5', 'sean6', 'sean7', 'sean8', 'sean9']);
  assert.ok(list.includes('sean4444'));
  assert.ok(list.at(-1).startsWith('player'));
  assert.ok(list.every(claimableHandle));
});

test('candidates: a name with no usable handle, or a reserved one, gets only generated player handles', () => {
  for (const name of ['日本語', 'Bo', '123', 'Admin', 'Staff', 'Player', null, '']) {
    const list = handleCandidates(name, () => 7);
    assert.ok(list.length >= 1, String(name));
    assert.ok(list.every((handle) => handle.startsWith('player') && claimableHandle(handle)), `${name}: ${list}`);
  }
});

test('a long base is truncated so suffixes still fit in 20 characters', () => {
  const list = handleCandidates('abcdefghijklmnopqrstuvwxyz', () => 3);
  assert.ok(list.every((handle) => handle.length <= 20));
  assert.equal(list[1], 'abcdefghijklmnopqrs2');
});

test('display name sanitizing: NFC, trim, collapse, strip Cc/Cf, graphemes counted', () => {
  assert.equal(sanitizeDisplayName('  Sean   G  '), 'Sean G');
  assert.equal(sanitizeDisplayName('Se\u200bAn\u202e'), 'SeAn');
  assert.equal(sanitizeDisplayName('Sea\u0301n'), 'Se\u00e1n'); // decomposed input comes back NFC-composed
  assert.equal(sanitizeDisplayName('a\tb\nc'), 'a b c');
  assert.equal(sanitizeDisplayName('\u200b \u200d'), null);
  assert.equal(sanitizeDisplayName(''), null);
  assert.equal(sanitizeDisplayName(7), null);
  assert.equal(sanitizeDisplayName('x'.repeat(20)), 'x'.repeat(20));
  assert.equal(sanitizeDisplayName('x'.repeat(21)), null);
  // Emoji are 2 UTF-16 units each; 20 of them are 20 graphemes and pass, 21 do not.
  assert.equal(sanitizeDisplayName('\u{1F600}'.repeat(20)), '\u{1F600}'.repeat(20));
  assert.equal(sanitizeDisplayName('\u{1F600}'.repeat(21)), null);
  // A family emoji (joined by ZWJ, which is stripped as Cf) is counted as what remains.
  assert.equal(sanitizeDisplayName('\u{1F468}\u200D\u{1F469}'), '\u{1F468}\u{1F469}');
});

// ------------------------------------------------------------- reserved

test('reserved words are exact-match on the key; barred words are contains-match', () => {
  for (const word of ['admin', 'root', 'support', 'player', 'test', 'settings', 'login', 'invite']) assert.equal(isReservedHandleKey(handleKey(word)), true, word);
  assert.equal(handleKeyBlocked(handleKey('adm_in')), true);
  assert.equal(handleKeyBlocked(handleKey('the_admin')), true);
  assert.equal(handleKeyBlocked(handleKey('supporter')), true);
  assert.equal(handleKeyBlocked(handleKey('where_on_earth')), true);
  assert.equal(handleKeyBlocked(handleKey('official_sean')), true);
  // Short words are exact-only, so ordinary names stay legal.
  for (const fine of ['edmond', 'devon', 'modesto', 'tester1', 'sean', 'gabe', 'meg', 'thadd', 'player4821']) assert.equal(handleKeyBlocked(handleKey(fine)), false, fine);
  assert.equal(isBarredHandleKey('seanfuckery'), true);
});

test('display names cannot read as the game or staff, or be profane, but ordinary names pass', () => {
  for (const bad of ['Admin', 'STAFF', 'Official', 'Support', 'Moderator', 'Where On Earth', 'Whereonearth', '\u00c1dmin', 'fuck you']) assert.equal(displayNameBlocked(bad), true, bad);
  for (const ok of ['Sean', 'Gabe', 'Meg', 'Thadd', 'Adminton Jones', 'Scunthorpe', 'Se\u00e1n', '日本語']) assert.equal(displayNameBlocked(ok), false, ok);
  assert.equal(acceptableDisplayName('  Sean '), 'Sean');
  assert.equal(acceptableDisplayName('Admin'), null);
});

// ---------------------------------------------------------------- claims

test('claim: sets a handle, stamps the change time, and writes the active claim', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  const now = 1_000_000;
  assert.deepEqual(await claimHandle(env, 'a', '@Sean_G', 'Sean', now), { ok: true, handle: 'sean_g', handleChangedAt: now });
  assert.deepEqual({ ...(await row(env, 'a')) }, { handle: 'sean_g', handle_key: 'seang', handle_changed_at: now });
  assert.equal((await claim(env, 'seang')).kind, 'active');
});

test('claim: invalid shapes answer 400 with the specific reason', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  const reason = async (value) => (await claimHandle(env, 'a', value, 'Sean')).body;
  assert.deepEqual(await reason('1abc'), { code: 'INVALID_HANDLE', reason: 'start_letter' });
  assert.deepEqual(await reason('ab'), { code: 'INVALID_HANDLE', reason: 'length' });
  assert.deepEqual(await reason('a b c'), { code: 'INVALID_HANDLE', reason: 'chars' });
  assert.deepEqual(await reason('a__bc'), { code: 'INVALID_HANDLE', reason: 'underscore' });
  assert.equal((await claimHandle(env, 'a', 'abc', 'Sean')).ok, true);
});

test('claim: taken, folded-taken, reserved and barred all answer the same 409 with only free suggestions', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await addUser(env, 'b', 'Sean Gray');
  await claimHandle(env, 'a', 'sean', 'Sean');
  let withSuggestions = 0;
  for (const attempt of ['sean', 'Sean', '@se_an', 's_e_a_n', 'admin', 'adm_in', 'official_bob', 'player']) {
    const result = await claimHandle(env, 'b', attempt, 'Sean Gray');
    assert.equal(result.ok, false, attempt);
    assert.equal(result.status, 409, attempt);
    assert.equal(result.body.code, 'handle_unavailable', attempt);
    assert.deepEqual(Object.keys(result.body).sort(), ['code', 'suggestions']);
    assert.ok(result.body.suggestions.length <= 3);
    for (const suggestion of result.body.suggestions) {
      assert.equal(claimableHandle(suggestion), true);
      assert.equal(await claim(env, handleKey(suggestion)), null, `${suggestion} must be free`);
    }
    if (result.body.suggestions.length) withSuggestions += 1;
  }
  assert.ok(withSuggestions > 0);
  assert.equal((await row(env, 'b')).handle, null);
});

test('claim: two players racing for one folded key get exactly one 200 and one 409', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await addUser(env, 'b', 'Sean');
  const results = await Promise.all([claimHandle(env, 'a', 'sharedname', 'Sean'), claimHandle(env, 'b', 'shared_name', 'Sean')]);
  assert.deepEqual(results.map((result) => result.ok).sort(), [false, true]);
  assert.equal(results.find((result) => !result.ok).status, 409);
  const owners = await env.DB.prepare("SELECT account_id FROM handle_claims WHERE handle_key = 'sharedname'").all();
  assert.equal(owners.results.length, 1);
});

test('claim: a rejected claim rolls back completely (profile and old claim untouched)', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await addUser(env, 'b', 'Bob');
  await claimHandle(env, 'a', 'first', 'Sean', 1000);
  await claimHandle(env, 'b', 'taken', 'Bob', 1000);
  const before = { ...(await row(env, 'a')) };
  const result = await claimHandle(env, 'a', 'taken', 'Sean', 1000 + 40 * DAY);
  assert.equal(result.status, 409);
  assert.deepEqual({ ...(await row(env, 'a')) }, before);
  assert.equal((await claim(env, 'first')).kind, 'active');
});

test('rename swaps claims atomically: the old key is held for 30 days, the new one is active', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await claimHandle(env, 'a', 'oldname', 'Sean', 1000);
  const at = 1000 + 31 * DAY;
  assert.equal((await claimHandle(env, 'a', 'newname', 'Sean', at)).ok, true);
  assert.deepEqual({ ...(await claim(env, 'oldname')) }, { handle_key: 'oldname', account_id: 'a', kind: 'held', expires_at: at + 30 * DAY, created_at: 1000 });
  assert.equal((await claim(env, 'newname')).kind, 'active');
  assert.equal((await row(env, 'a')).handle, 'newname');
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM handle_claims WHERE account_id = 'a'").first()).n, 2);
});

test('held key: nobody else can take it during the hold, the previous owner can reclaim it, anyone can after it expires', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await addUser(env, 'b', 'Bob');
  await claimHandle(env, 'a', 'oldname', 'Sean', 1000);
  const renamedAt = 1000 + 31 * DAY;
  await claimHandle(env, 'a', 'newname', 'Sean', renamedAt);
  const during = await claimHandle(env, 'b', 'old_name', 'Bob', renamedAt + 5 * DAY);
  assert.equal(during.status, 409);
  assert.equal(during.body.code, 'handle_unavailable');
  const reclaim = await claimHandle(env, 'a', 'oldname', 'Sean', renamedAt + 31 * DAY);
  assert.equal(reclaim.ok, true);
  assert.equal((await claim(env, 'oldname')).kind, 'active');
  assert.equal((await claim(env, 'newname')).kind, 'held');
  const late = await claimHandle(env, 'b', 'newname', 'Bob', renamedAt + 62 * DAY);
  assert.equal(late.ok, true);
  assert.equal((await claim(env, 'newname')).account_id, 'b');
});

test('cooldown: 429 with the end date; an auto-assigned handle skips it once', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  assert.deepEqual(await ensureHandle(env, 'a', 'Sean', 5000), { handle: 'sean', assigned: true });
  assert.equal((await row(env, 'a')).handle_changed_at, null);
  assert.equal((await claimHandle(env, 'a', 'sean_g', 'Sean', 6000)).ok, true);
  assert.equal((await row(env, 'a')).handle_changed_at, 6000);
  const blocked = await claimHandle(env, 'a', 'seanny', 'Sean', 6000 + 10 * DAY);
  assert.deepEqual({ status: blocked.status, body: blocked.body }, { status: 429, body: { code: 'handle_cooldown', availableAt: 6000 + 30 * DAY } });
  assert.equal((await row(env, 'a')).handle, 'sean_g');
  assert.equal((await claimHandle(env, 'a', 'seanny', 'Sean', 6000 + 30 * DAY)).ok, true);
});

test('re-spelling your own key (sean to se_an) changes only the spelling and spends no cooldown', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await claimHandle(env, 'a', 'sean', 'Sean', 1000);
  assert.equal((await claimHandle(env, 'a', 'se_an', 'Sean', 2000)).ok, true);
  assert.deepEqual({ ...(await row(env, 'a')) }, { handle: 'se_an', handle_key: 'sean', handle_changed_at: 1000 });
  assert.equal((await claim(env, 'sean')).kind, 'active');
});

test('suggestions: at most 3, each free at that moment, built from the typed handle and a second display word', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await claimHandle(env, 'a', 'sean', 'Sean');
  const list = await suggestHandles(env, 'someone-else', '@sean', 'Sean Gray');
  assert.ok(list.length >= 1 && list.length <= 3);
  assert.equal(list[0], 'seang');
  for (const handle of list) assert.equal(await claim(env, handleKey(handle)), null);
});

// ------------------------------------------------------- auto-assign

test('auto-assign: derived handle, then next free suffix for later accounts, first change free', async () => {
  const env = await fixture();
  for (const id of ['a', 'b', 'c']) await addUser(env, id, 'Sean');
  assert.equal((await ensureHandle(env, 'a', 'Sean')).handle, 'sean');
  assert.equal((await ensureHandle(env, 'b', 'Se\u00e1n')).handle, 'sean2');
  assert.equal((await ensureHandle(env, 'c', 's e a n')).handle, 'sean3');
  assert.equal((await row(env, 'b')).handle_changed_at, null);
  assert.deepEqual(await ensureHandle(env, 'a', 'Sean'), { handle: 'sean', assigned: false });
});

test('auto-assign always succeeds: unusable, reserved and crowded names end on a unique handle', async () => {
  const env = await fixture();
  const names = ['日本語', 'Bo', 'Admin', 'Staff', 'Player', '123'];
  for (const [index, displayName] of names.entries()) {
    await addUser(env, `u${index}`, displayName);
    const result = await ensureHandle(env, `u${index}`, displayName);
    assert.equal(result.assigned, true, displayName);
    assert.match(result.handle, /^player\d{6}$/);
  }
  for (let n = 0; n < 16; n += 1) await addUser(env, `s${n}`, 'Sean');
  for (let n = 0; n < 16; n += 1) assert.equal((await ensureHandle(env, `s${n}`, 'Sean')).assigned, true);
  const keys = (await env.DB.prepare('SELECT handle_key FROM profiles WHERE handle_key IS NOT NULL').all()).results.map((entry) => entry.handle_key);
  assert.equal(keys.length, 22);
  assert.equal(new Set(keys).size, keys.length);
});

test('auto-assign skips handles held by someone else, and an account with no profile row returns null', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await addUser(env, 'b', 'Sean');
  await claimHandle(env, 'a', 'sean', 'Sean', 1000);
  await claimHandle(env, 'a', 'seana', 'Sean', 1000 + 31 * DAY); // sean is now held by a
  assert.equal((await ensureHandle(env, 'b', 'Sean', 1000 + 32 * DAY)).handle, 'sean2');
  assert.equal(await ensureHandle(env, 'nobody', 'Sean'), null);
});

test('exact-match lookup: canonicalizes, finds the active owner, and hides everything else identically', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await claimHandle(env, 'a', 'sean', 'Sean', 1000);
  assert.deepEqual(await lookupByHandle(env, ' @SEAN '), { accountId: 'a', displayName: 'Sean', handle: 'sean' });
  assert.deepEqual(await lookupByHandle(env, 'se_an'), { accountId: 'a', displayName: 'Sean', handle: 'sean' });
  assert.equal(await lookupByHandle(env, 'sea'), null);
  assert.equal(await lookupByHandle(env, 'admin'), null);
  assert.equal(await lookupByHandle(env, '!!'), null);
  await claimHandle(env, 'a', 'other', 'Sean', 1000 + 31 * DAY);
  assert.equal(await lookupByHandle(env, 'sean'), null); // held: not found, no redirect
});

// ------------------------------------------------------------ endpoints

test('POST /v1/friends/handle: 200, 400, 409 with suggestions, 429 with availableAt', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean');
  await addUser(env, 'b', 'Bob');
  assert.equal((await post(env, 'a', '/v1/friends/handle', { nope: 1 })).status, 400);
  assert.equal((await post(env, null, '/v1/friends/handle', { handle: 'abc' })).status, 401);
  const ok = await post(env, 'a', '/v1/friends/handle', { handle: '@Sean' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.handle, 'sean');
  assert.equal(ok.body.me.handle, 'sean');
  assert.equal(ok.body.me.displayName, 'Sean');
  const bad = await post(env, 'b', '/v1/friends/handle', { handle: '9bob' });
  assert.deepEqual({ status: bad.status, body: bad.body }, { status: 400, body: { code: 'INVALID_HANDLE', reason: 'start_letter' } });
  const taken = await post(env, 'b', '/v1/friends/handle', { handle: 'sean' });
  assert.equal(taken.status, 409);
  assert.equal(taken.body.code, 'handle_unavailable');
  assert.ok(Array.isArray(taken.body.suggestions));
  const reserved = await post(env, 'b', '/v1/friends/handle', { handle: 'admin' });
  assert.equal(reserved.status, 409);
  assert.equal(reserved.body.code, 'handle_unavailable');
  await post(env, 'b', '/v1/friends/handle', { handle: 'bobby' });
  const cooled = await post(env, 'b', '/v1/friends/handle', { handle: 'bobbo' });
  assert.equal(cooled.status, 429);
  assert.equal(cooled.body.code, 'handle_cooldown');
  assert.ok(cooled.body.availableAt > Date.now() + 29 * DAY);
  const profile = await get(env, 'b', '/v1/friends');
  assert.equal(profile.body.me.handle, 'bobby');
  assert.ok(profile.body.me.handleChangeableAt > Date.now());
});

test('setting a display name silently assigns a handle; a rejected name changes nothing', async () => {
  const env = await fixture();
  await addUser(env, 'a');
  const named = await post(env, 'a', '/v1/friends/profile', { displayName: '  Sean  ' });
  assert.equal(named.status, 200);
  assert.equal(named.body.me.displayName, 'Sean');
  assert.equal(named.body.me.handle, 'sean');
  assert.equal(named.body.handleAssigned, true);
  const renamed = await post(env, 'a', '/v1/friends/profile', { displayName: 'Seanie' });
  assert.equal(renamed.body.me.handle, 'sean');
  assert.equal(renamed.body.handleAssigned, undefined);
  assert.equal((await post(env, 'a', '/v1/friends/profile', { displayName: 'Admin' })).body.code, 'INVALID_NAME');
  assert.equal((await post(env, 'a', '/v1/friends/profile', { displayName: 'x'.repeat(21) })).body.code, 'INVALID_NAME');
  assert.equal((await post(env, 'a', '/v1/friends/profile', { sharePins: false })).body.me.handle, 'sean');
});

test('invite accept auto-assigns, never fails on a handle, and the payloads carry handle additively', async () => {
  const env = await fixture();
  await addUser(env, 'a');
  await addUser(env, 'b');
  await post(env, 'a', '/v1/friends/profile', { displayName: 'Sean' });
  // b has a name from before handles existed: no handle yet.
  await env.DB.prepare("INSERT INTO profiles (account_id, display_name, share_pins, updated_at) VALUES ('b', 'Sean', 1, 1) ON CONFLICT (account_id) DO UPDATE SET display_name = 'Sean'").run();
  const created = await post(env, 'a', '/v1/friends/invites');
  const preview = await post(env, 'b', '/v1/friends/invites/preview', { token: created.body.token });
  assert.deepEqual(preview.body, { inviterName: 'Sean', inviterHandle: 'sean' });
  const accepted = await post(env, 'b', '/v1/friends/invites/accept', { token: created.body.token });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.handle, 'sean2');
  assert.equal(accepted.body.handleAssigned, true);
  assert.equal(accepted.body.friend.handle, 'sean');
  const list = await get(env, 'b', '/v1/friends');
  assert.equal(list.body.me.handle, 'sean2');
  assert.equal(list.body.friends[0].handle, 'sean');
  assert.equal((await get(env, 'a', '/v1/friends')).body.friends[0].handle, 'sean2');
  assert.equal((await get(env, 'b', '/v1/progression/friend?friendId=a')).body.handle, 'sean');
  assert.equal((await get(env, 'b', '/v1/progression')).body.handle, 'sean2');
  const created2 = await post(env, 'a', '/v1/friends/invites');
  const again = await post(env, 'b', '/v1/friends/invites/accept', { token: created2.body.token });
  assert.equal(again.body.handleAssigned, undefined);
});

test('a payload for an account with no handle simply omits it (old rows stay valid)', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Ann');
  await addUser(env, 'b', 'Ben');
  await env.DB.prepare("INSERT INTO friendships (account_id, friend_id, created_at) VALUES ('a','b',1),('b','a',1)").run();
  const list = await get(env, 'a', '/v1/friends');
  assert.equal(Object.hasOwn(list.body.friends[0], 'handle'), false);
  assert.equal(list.body.me.handle, null);
  assert.equal(Object.hasOwn((await get(env, 'a', '/v1/progression/friend?friendId=b')).body, 'handle'), false);
});

// ------------------------------------------- migration and backfill

const PRODUCTION = [['sean-id', 'Sean', 1], ['gabe-id', 'Gabe', 2], ['meg-id', 'Meg', 3], ['thadd-id', 'Thadd', 4]];

test('migration 0018 applies on a production-shaped database holding the 4 existing profiles', async () => {
  const env = await fixture({ withHandles: false });
  for (const [id, displayName, createdAt] of PRODUCTION) await addUser(env, id, displayName, createdAt);
  await env.DB.exec(sql('0018_unique_handles.sql'));
  const profiles = (await env.DB.prepare('SELECT display_name, handle, handle_key FROM profiles ORDER BY updated_at').all()).results;
  assert.deepEqual(profiles.map((entry) => entry.display_name), ['Sean', 'Gabe', 'Meg', 'Thadd']);
  assert.ok(profiles.every((entry) => entry.handle === null && entry.handle_key === null));
  assert.throws(() => env.DB.prepare("INSERT INTO handle_claims (handle_key, account_id, kind, expires_at, created_at) VALUES ('x', 'sean-id', 'held', NULL, 1)").run());
  assert.throws(() => env.DB.prepare("INSERT INTO handle_claims (handle_key, account_id, kind, expires_at, created_at) VALUES ('x', 'nobody', 'active', NULL, 1)").run());
});

test('backfill dry run on the 4 current names proposes sean, gabe, meg, thadd with no collisions', () => {
  const rows = PRODUCTION.map(([accountId, displayName, createdAt]) => ({ account_id: accountId, display_name: displayName, created_at: createdAt }));
  const plan = planHandleBackfill(rows, []);
  assert.deepEqual(plan.map(({ accountId, displayName, handle, key }) => [accountId, displayName, handle, key]), [
    ['sean-id', 'Sean', 'sean', 'sean'], ['gabe-id', 'Gabe', 'gabe', 'gabe'], ['meg-id', 'Meg', 'meg', 'meg'], ['thadd-id', 'Thadd', 'thadd', 'thadd'],
  ]);
  assert.equal(new Set(plan.map((item) => item.key)).size, 4);
});

test('backfill collisions: the oldest account keeps the plain handle; later ones take the next suffix; planning is deterministic', () => {
  const rows = [
    { account_id: 'z', display_name: 'Sean', created_at: 30 },
    { account_id: 'a', display_name: 'Se\u00e1n', created_at: 10 },
    { account_id: 'm', display_name: 's e a n', created_at: 20 },
    { account_id: 'q', display_name: '日本語', created_at: 40 },
    { account_id: 'r', display_name: 'Admin', created_at: 50 },
  ];
  const plan = planHandleBackfill(rows, ['sean2']);
  assert.deepEqual(plan.map((item) => [item.accountId, item.handle]), [['a', 'sean'], ['m', 'sean3'], ['z', 'sean4'], ['q', 'player0001'], ['r', 'player0002']]);
  assert.deepEqual(planHandleBackfill(rows, ['sean2']), plan);
});

test('backfill is re-runnable: apply, re-apply and a final sweep after a late accept keep one handle per account', async () => {
  const env = await fixture({ withHandles: false });
  for (const [id, displayName, createdAt] of PRODUCTION) await addUser(env, id, displayName, createdAt);
  await env.DB.exec(sql('0018_unique_handles.sql'));
  const run = async () => {
    const rows = (await env.DB.prepare(BACKFILL_SELECT).all()).results;
    const claims = (await env.DB.prepare(CLAIMS_SELECT).all()).results.map((entry) => entry.handle_key);
    const plan = planHandleBackfill(rows, claims);
    for (const item of plan) for (const statement of backfillStatements(item, 99)) await env.DB.exec(statement);
    return plan;
  };
  assert.deepEqual((await run()).map((item) => item.handle), ['sean', 'gabe', 'meg', 'thadd']);
  assert.deepEqual(await run(), []);
  // An invite accept lands between the backfill and the rollout finishing.
  await addUser(env, 'late', 'Sean', 1000);
  assert.deepEqual((await run()).map((item) => [item.accountId, item.handle]), [['late', 'sean2']]);
  const counts = await env.DB.prepare('SELECT COUNT(DISTINCT handle_key) AS keys, COUNT(handle_key) AS rows FROM profiles').first();
  assert.deepEqual({ ...counts }, { keys: 5, rows: 5 });
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM handle_claims WHERE kind = 'active'").first()).n, 5);
});

test('backfill apply never overwrites a handle or steals a key claimed after the plan', async () => {
  const env = await fixture();
  await addUser(env, 'a', 'Sean', 1);
  await addUser(env, 'b', 'Sean', 2);
  const plan = planHandleBackfill([{ account_id: 'a', display_name: 'Sean', created_at: 1 }], []);
  await claimHandle(env, 'b', 'sean', 'Sean', 5); // b wins sean between the plan and the apply
  for (const statement of backfillStatements(plan[0], 9)) await env.DB.exec(statement);
  assert.equal((await row(env, 'a')).handle, null);
  assert.equal((await claim(env, 'sean')).account_id, 'b');
  await claimHandle(env, 'a', 'seana', 'Sean', 10);
  for (const statement of backfillStatements(plan[0], 11)) await env.DB.exec(statement);
  assert.equal((await row(env, 'a')).handle, 'seana');
});
