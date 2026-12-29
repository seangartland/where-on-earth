import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function response(status, data) {
  return { status, ok: status >= 200 && status < 300, json: async () => data };
}

function makeLocalStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => store.clear(),
  };
}

globalThis.location = new URL('https://game.local/?accounts=1');
globalThis.window = new EventTarget();
globalThis.CustomEvent = class CustomEvent extends Event {
  constructor(type, options) { super(type); this.detail = options?.detail; }
};
globalThis.localStorage = makeLocalStorage();

const { PACK_KEY, PACK_QUEUE_KEY, ACCOUNT_KEY } = await import('../src/core/config.js');
const { readPack, writePack, ensurePack, completePack } = await import('../src/meta/pack-store.js');
const { submitPackOpen, flushPendingQueue } = await import('../src/account/friends.js');

const pool = [{ id: 'one' }, { id: 'two' }, { id: 'three' }, { id: 'four' }];
const empty = () => ({
  skips: 12, skipCredit: 0, stamina: { stored: 2, nextAt: null }, byType: { capitals: null, landmarks: null },
});
const readPackQueue = () => {
  const raw = globalThis.localStorage.getItem(PACK_QUEUE_KEY);
  return raw ? JSON.parse(raw).entries : [];
};
function signOut() { globalThis.localStorage.removeItem(ACCOUNT_KEY); }
function signIn() {
  globalThis.localStorage.setItem(ACCOUNT_KEY, JSON.stringify({
    sessionToken: 'session-token', expiresAt: Date.now() + 60_000, deviceId: 'dev_abcdef0123456789',
  }));
}

test.beforeEach(() => { globalThis.localStorage.clear(); signOut(); });

test('a drawn pack is minted an id that stays stable for the life of the pack', () => {
  const record = empty();
  writePack(record);
  const pack = ensurePack(record, 'capitals', pool);
  assert.match(pack.id, /^pk_[0-9a-f]{32}$/);
  const firstId = pack.id;
  // Resuming the same pack (a later ensure, as the select screen does on
  // every visit) keeps the id, and the stored record carries it.
  const resumed = ensurePack(readPack(), 'capitals', pool);
  assert.equal(resumed.id, firstId);
  assert.equal(JSON.parse(globalThis.localStorage.getItem(PACK_KEY)).byType.capitals.id, firstId);
});

test('a newly drawn pack gets a new id', () => {
  const record = empty();
  writePack(record);
  const first = ensurePack(record, 'capitals', pool);
  completePack(record, 'capitals');
  const second = ensurePack(record, 'capitals', pool);
  assert.match(second.id, /^pk_[0-9a-f]{32}$/);
  assert.notEqual(second.id, first.id);
});

test('a stored pack drawn before ids existed is backfilled once and keeps it', () => {
  const record = empty();
  record.byType.capitals = { ids: ['one', 'two', 'three'], results: [null, null, null], torn: false };
  writePack(record);
  const pack = ensurePack(readPack(), 'capitals', pool);
  assert.match(pack.id, /^pk_[0-9a-f]{32}$/);
  assert.equal(JSON.parse(globalThis.localStorage.getItem(PACK_KEY)).byType.capitals.id, pack.id);
  assert.equal(ensurePack(readPack(), 'capitals', pool).id, pack.id);
});

test('a signed-in pack-open submission posts exactly one event carrying the pack id', async () => {
  signIn();
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return response(200, { awarded: true, amount: 5 });
  };
  const packId = 'pk_0123456789abcdef0123456789abcdef';
  await submitPackOpen(packId);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/v1/pack/open'));
  assert.deepEqual(calls[0].body, { packId });
  assert.deepEqual(readPackQueue(), []);
});

test('a signed-out or failed submission queues once per pack and flushes on sign-in', async () => {
  const packId = 'pk_0123456789abcdef0123456789abcdef';
  globalThis.fetch = () => { throw new Error('signed-out submission must never request'); };
  await submitPackOpen(packId);
  await submitPackOpen(packId);
  assert.deepEqual(readPackQueue(), [packId]);

  signIn();
  globalThis.fetch = async () => { throw new Error('offline'); };
  await submitPackOpen(packId);
  assert.deepEqual(readPackQueue(), [packId], 'a failed submission stays queued, still once');

  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return response(200, { awarded: true, amount: 5 });
  };
  await flushPendingQueue();
  assert.deepEqual(calls.map((call) => call.body), [{ packId }]);
  assert.deepEqual(readPackQueue(), []);

  await flushPendingQueue();
  assert.equal(calls.length, 1, 'a flushed pack is never resubmitted');
});

test('the tear submits the pack-open event with the pack id', () => {
  const source = fs.readFileSync(new URL('../src/modes/pack.js', import.meta.url), 'utf8');
  const tear = source.slice(source.indexOf('current.torn = true'));
  assert.match(tear.slice(0, 400), /submitPackOpen\(current\.id\)/);
});
