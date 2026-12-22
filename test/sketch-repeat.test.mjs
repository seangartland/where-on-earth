// BRIEF-SKETCH-REPEAT.md, restated for set-in-stone Sketch: a pool change (the
// 2026-12-07 empire quarantine) and a skipped day used to let two players deal
// different Sketch picks for the same date. Now the worker deals each date once
// (account-worker getCanonicalDrawTargets), every client reads that row, and the
// friend chips refuse to pair a friend's drawing with a different target.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

globalThis.location ??= new URL('https://where-on.earth/');
const { fetchCanonicalDrawIds, openDailySketch } = await import('../src/modes/daily-draw.js');
const { drawFriendRows, friendRoundMatchesTarget, mountDrawFriendChips } = await import('../src/modes/daily-draw-friends.js');
const { getCanonicalDrawTargets } = await import('../account-worker/src/friends.js');

const POOL_URL = 'https://pool.test/draw-targets.json';
const pool = Array.from({ length: 220 }, (_, index) => ({ id: `country:${index}`, source: 'country', eligible: true }))
  .concat(Array.from({ length: 60 }, (_, index) => ({ id: `state:US-${index}`, source: 'state', eligible: true })));
const todayUtc = () => new Date().toISOString().slice(0, 10);

function storageWith(sessions) {
  return {
    value: JSON.stringify(sessions),
    getItem(key) { return key === 'where-on-earth-daily-draw-v1' ? this.value : null; },
    setItem(key, value) { if (key === 'where-on-earth-daily-draw-v1') this.value = value; },
  };
}

class Statement {
  constructor(database, sql, values = []) { this.database = database; this.sql = sql; this.values = values; }
  bind(...values) { return new Statement(this.database, this.sql, values); }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() { const result = this.database.prepare(this.sql).run(...this.values); return { meta: { changes: Number(result.changes) } }; }
}

// The real worker route over an in-memory D1, reached through the client's own fetch.
function workerWith(targets) {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync(new URL('../account-worker/migrations/0014_daily_draw_canonical_days.sql', import.meta.url), 'utf8'));
  const DB = { prepare: (sql) => new Statement(database, sql) };
  const requests = [];
  const state = { poolUp: true };
  globalThis.fetch = async (url, init = {}) => {
    const parsed = new URL(url);
    requests.push({ path: parsed.pathname + parsed.search, headers: init.headers || {} });
    if (url === POOL_URL) {
      if (!state.poolUp) throw new Error('pool is down');
      return new Response(JSON.stringify({ targets }));
    }
    if (parsed.pathname === '/v1/daily/draw/canonical') return getCanonicalDrawTargets(new Request(url, init), { DB, DRAW_TARGETS_URL: POOL_URL });
    throw new Error(`unexpected request ${url}`);
  };
  const seed = (date, ids) => database.prepare('INSERT INTO daily_draw_canonical_days (local_date, target_ids, created_at) VALUES (?, ?, 1)').run(date, JSON.stringify(ids));
  const rows = () => database.prepare('SELECT local_date, target_ids FROM daily_draw_canonical_days ORDER BY local_date').all();
  return { seed, rows, requests, breakPool: () => { state.poolUp = false; } };
}

test('two clients read identical Sketch picks even when one skipped yesterday', async () => {
  const worker = workerWith(pool);
  const served = ['country:1', 'country:2', 'country:3', 'country:4', 'state:US-5'];
  worker.seed('2026-01-01', served); // an earlier day's actually served deal
  const clientA = storageWith({ '2026-01-01': { date: '2026-01-01', targetIds: served, startedAt: Date.now(), rounds: [] } });
  const clientB = storageWith({}); // never opened it
  globalThis.localStorage = clientA;
  const picksA = await fetchCanonicalDrawIds(todayUtc());
  globalThis.localStorage = clientB;
  const picksB = await fetchCanonicalDrawIds(todayUtc());
  assert.deepEqual(picksA, picksB);
  assert.equal(picksA.length, 5);
  for (const id of served) assert.equal(picksB.includes(id), false, `${id} repeated for client B`);
  assert.equal(worker.rows().filter((row) => row.local_date === todayUtc()).length, 1, 'dealt once');
});

test('a new deal excludes every actually-served target from the earlier stored days', async () => {
  const worker = workerWith(pool);
  const served = [['country:0', 'country:1', 'country:2', 'country:3', 'state:US-1'],
    ['country:6', 'country:7', 'country:8', 'country:9', 'state:US-2'],
    ['country:12', 'country:13', 'country:14', 'country:15', 'state:US-3']];
  served.forEach((ids, index) => worker.seed(`2026-01-0${index + 1}`, ids));
  globalThis.localStorage = storageWith({});
  const picks = await fetchCanonicalDrawIds(todayUtc());
  assert.equal(picks.length, 5);
  for (const id of served.flat()) assert.equal(picks.includes(id), false, `${id} repeated`);
});

test('a dealt Sketch day is read from its stored row, with no pool needed', async () => {
  const worker = workerWith(pool);
  globalThis.localStorage = storageWith({});
  const first = await fetchCanonicalDrawIds(todayUtc());
  worker.breakPool();
  assert.deepEqual(await fetchCanonicalDrawIds(todayUtc()), first);
  assert.equal(worker.rows().length, 1);
});

test('an unreachable canonical route fails opening: no local deal, nothing stored', async () => {
  globalThis.localStorage = storageWith({});
  const before = globalThis.localStorage.value;
  globalThis.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(openDailySketch({ date: todayUtc(), targets: pool }));
  assert.equal(globalThis.localStorage.value, before, 'no session was created without the dealt row');
});

test('the canonical route is public and read once per call, with the client local date', async () => {
  const worker = workerWith(pool);
  globalThis.localStorage = {
    getItem: (key) => key === 'where-on-earth-account-v1' ? JSON.stringify({ sessionToken: 'tok', expiresAt: Date.now() + 60_000 }) : null,
    setItem() {},
  };
  await fetchCanonicalDrawIds(todayUtc());
  const canonical = worker.requests.filter((request) => request.path.startsWith('/v1/daily/draw/canonical'));
  assert.equal(canonical.length, 1);
  assert.equal(canonical[0].path, `/v1/daily/draw/canonical?date=${todayUtc()}`);
  assert.equal(JSON.stringify(canonical[0].headers).includes('authorization'), false);
});

test('a friend round drawn against a different target is not comparable', () => {
  const friends = [
    { friendId: 'thadd', completedAt: 1, rounds: [{ slot: 0, targetId: 'extent:orinoco-delta', total: 700 }] },
    { friendId: 'ana', completedAt: 2, rounds: [{ slot: 0, targetId: 'country:United Arab Emirates', total: 600 }] },
    { friendId: 'old-worker', completedAt: 3, rounds: [{ slot: 0, total: 500 }] },
  ];
  assert.deepEqual(drawFriendRows(friends, 0, 'country:United Arab Emirates').map((row) => row.friendId), ['ana', 'old-worker']);
  assert.equal(friendRoundMatchesTarget({ targetId: 'extent:orinoco-delta' }, 'country:United Arab Emirates'), false);
  assert.equal(friendRoundMatchesTarget({}, 'country:United Arab Emirates'), false);
  assert.equal(friendRoundMatchesTarget({ targetId: 'country:United Arab Emirates' }, 'country:United Arab Emirates'), true);
});

test('a friend round for the same target at a different slot pairs by target', () => {
  // 2026-12-08 as stored: the friend's day is the viewer's day shifted by
  // one slot, with one extra target at the front and one missing at the end.
  const thadd = {
    friendId: 'thadd', completedAt: 1,
    rounds: [
      { slot: 0, targetId: 'extent:orinoco-delta', total: 700 },
      { slot: 1, targetId: 'country:United Arab Emirates', total: 810 },
      { slot: 2, targetId: 'country:Lithuania', total: 620 },
      { slot: 3, targetId: 'extent:lake-erie', total: 940 },
      { slot: 4, targetId: 'extent:black-sea', total: 555 },
    ],
  };
  const uae = drawFriendRows([thadd], 0, 'country:United Arab Emirates');
  assert.deepEqual(uae.map((row) => [row.friendId, row.score, row.roundSlot]), [['thadd', 810, 1]]);
  const erie = drawFriendRows([thadd], 2, 'extent:lake-erie');
  assert.deepEqual(erie.map((row) => [row.friendId, row.score, row.roundSlot]), [['thadd', 940, 3]]);
  // The viewer's last target was never dealt to the friend: genuinely empty.
  assert.deepEqual(drawFriendRows([thadd], 4, 'extent:kola-peninsula'), []);
});

// Minimal DOM for the chip strip: enough for createElement, append, and click.
function fakeDocument() {
  const element = () => ({
    children: [], listeners: {}, attributes: {},
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    remove() {},
  });
  return { createElement: () => element() };
}

function chipButtons(strip) {
  const group = strip.children.find((node) => node.className === 'draw-friend-chips');
  return group ? group.children : [];
}

test('tapping a friend whose round has a different target keeps the player drawing and drops the chip', async () => {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const drawn = [];
  const own = { total: 800, points: [[54, 24]] };
  const widget = mountDrawFriendChips({
    host, date: '2026-12-08', slot: 0, targetId: 'country:United Arab Emirates', ownRound: own,
    // The summary predates targetId, so only the fetch can catch the mismatch.
    friends: [{ friendId: 'thadd', displayName: 'Thadd', completedAt: 1, rounds: [{ slot: 0, total: 700 }] }],
    renderDrawing: (points) => drawn.push(points),
    fetchRound: async () => ({ targetId: 'extent:orinoco-delta', round: { slot: 0, points: [[-61, 9]], total: 700 } }),
  });
  const [, thadd] = chipButtons(widget.element);
  await thadd.listeners.click();
  assert.deepEqual(drawn, [own.points], 'only the player drawing was rendered');
  assert.equal(widget.selection.selectedFriendId, null);
  assert.equal(chipButtons(widget.element).length, 0, 'the non-comparable friend left the strip');
});

test('tapping a friend whose round has the same target swaps the drawing in', async () => {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const drawn = [];
  const widget = mountDrawFriendChips({
    host, date: '2026-12-08', slot: 1, targetId: 'country:United Arab Emirates', ownRound: { total: 800, points: [[54, 24]] },
    friends: [{ friendId: 'thadd', displayName: 'Thadd', completedAt: 1, rounds: [{ slot: 1, targetId: 'country:United Arab Emirates', total: 700 }] }],
    renderDrawing: (points) => drawn.push(points),
    fetchRound: async () => ({ targetId: 'country:United Arab Emirates', round: { slot: 1, points: [[55, 25]], total: 700 } }),
  });
  const [, thadd] = chipButtons(widget.element);
  await thadd.listeners.click();
  assert.deepEqual(drawn, [[[55, 25]]]);
  assert.equal(widget.selection.selectedFriendId, 'thadd');
});

test('a friend seal colour paints swapped drawings in reveal and ranked results', async () => {
  for (const ranked of [false, true]) {
    globalThis.document = fakeDocument();
    const host = document.createElement('div');
    const inks = [];
    const widget = mountDrawFriendChips({
      host, date: '2026-12-08', slot: 1, targetId: 'country:United Arab Emirates', ranked,
      ownRound: { total: 800, points: [[54, 24]] }, ownInk: '#FF4D8D',
      friends: [{ friendId: 'thadd', displayName: 'Thadd', seal: { disc: 'green', initials: 'T' }, completedAt: 1, rounds: [{ slot: 1, targetId: 'country:United Arab Emirates', total: 700 }] }],
      renderDrawing: (_points, _round, ink) => inks.push(ink),
      fetchRound: async () => ({ targetId: 'country:United Arab Emirates', seal: { disc: 'green', initials: 'T' }, round: { slot: 1, points: [[55, 25]], total: 700 } }),
    });
    const thadd = chipButtons(widget.element).find((chip) => chip.children?.[1]?.textContent === 'Thadd');
    await thadd.listeners.click();
    assert.deepEqual(inks, ['#2E9B3E']);
  }
});

test('a friend payload without a seal disc gets the stable default for their id in reveal and results', async () => {
  const { stableSealDisc, SEAL_DISC_COLORS } = await import('../src/account/seal-palette.js');
  for (const ranked of [false, true]) {
    globalThis.document = fakeDocument();
    const host = document.createElement('div');
    const inks = [];
    const widget = mountDrawFriendChips({
      host, date: '2026-12-08', slot: 1, targetId: 'country:United Arab Emirates', ranked,
      ownRound: { total: 800, points: [[54, 24]] }, ownInk: '#FF4D8D',
      friends: [{ friendId: 'thadd', displayName: 'Thadd', completedAt: 1, rounds: [{ slot: 1, targetId: 'country:United Arab Emirates', total: 700 }] }],
      renderDrawing: (_points, _round, ink) => inks.push(ink),
      fetchRound: async () => ({ targetId: 'country:United Arab Emirates', round: { slot: 1, points: [[55, 25]], total: 700 } }),
    });
    const thadd = chipButtons(widget.element).find((chip) => chip.children?.[1]?.textContent === 'Thadd');
    await thadd.listeners.click();
    assert.deepEqual(inks, [SEAL_DISC_COLORS[stableSealDisc('thadd')]]);
  }
});

test('the player drawing retains the player ink in ranked results', async () => {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const inks = [];
  const widget = mountDrawFriendChips({
    host, date: '2026-12-08', slot: 1, targetId: 'country:United Arab Emirates', ranked: true,
    ownRound: { total: 800, points: [[54, 24]] }, ownInk: '#FF4D8D',
    friends: [{ friendId: 'thadd', displayName: 'Thadd', completedAt: 1, rounds: [{ slot: 1, targetId: 'country:United Arab Emirates', total: 700 }] }],
    renderDrawing: (_points, _round, ink) => inks.push(ink),
  });
  const you = chipButtons(widget.element).find((chip) => chip.children?.[1]?.textContent === 'You');
  await you.listeners.click();
  assert.deepEqual(inks, ['#FF4D8D']);
});
