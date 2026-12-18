// BRIEF-SKETCH-REPEAT.md: a pool change (the 2026-12-07 empire quarantine)
// and a skipped day let two players deal different Sketch picks for the same
// date, repeating a target one of them was served the day before. Dealing
// now merges the worker's shared served history with local history, and the
// friend chips refuse to pair a friend's drawing with a different target.
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.location ??= new URL('https://where-on.earth/');
const { dailyDrawIds, sketchServedIds, fetchSharedServedIds, DRAW_SEED_VERSION } = await import('../src/modes/daily-draw.js');
const { drawFriendRows, friendRoundMatchesTarget, mountDrawFriendChips } = await import('../src/modes/daily-draw-friends.js');

const pool = Array.from({ length: 220 }, (_, index) => ({ id: `country:${index}`, source: 'country', eligible: true }))
  .concat(Array.from({ length: 60 }, (_, index) => ({ id: `state:US-${index}`, source: 'state', eligible: true })));
// A 34-target quarantine, like 2026-12-07's, that shifts the replayed history.
const quarantined = new Set(Array.from({ length: 34 }, (_, index) => `country:${index * 6}`));
const shrunk = pool.filter((target) => !quarantined.has(target.id));

function storageWith(sessions) {
  return {
    value: JSON.stringify(sessions),
    getItem(key) { return key === 'where-on-earth-daily-draw-v1' ? this.value : null; },
    setItem(key, value) { if (key === 'where-on-earth-daily-draw-v1') this.value = value; },
  };
}

test('two clients deal identical Sketch picks after a pool change when one skipped yesterday', async () => {
  const yesterday = '2026-11-07';
  const today = '2026-11-08';
  // Yesterday was dealt from the pre-quarantine pool and actually served.
  const served = dailyDrawIds(yesterday, pool);
  const shared = async () => served; // the worker's union across accounts
  const clientA = storageWith({ [yesterday]: { date: yesterday, targetIds: served, startedAt: Date.now(), rounds: [] } });
  const clientB = storageWith({});

  // The incident: client B, local-only (the unfixed path), repeats a target
  // it never saw but everyone else was served yesterday; client A does not.
  globalThis.localStorage = clientB;
  const unfixedB = dailyDrawIds(today, shrunk, DRAW_SEED_VERSION, await sketchServedIds(today, async () => []));
  globalThis.localStorage = clientA;
  const unfixedA = dailyDrawIds(today, shrunk, DRAW_SEED_VERSION, await sketchServedIds(today, async () => []));
  const repeated = unfixedB.filter((id) => served.includes(id));
  assert.ok(repeated.length > 0, 'precondition: the local-only path repeats a served target for client B');
  assert.notDeepEqual(unfixedA, unfixedB, 'precondition: the local-only path diverges');

  globalThis.localStorage = clientA;
  const picksA = dailyDrawIds(today, shrunk, DRAW_SEED_VERSION, await sketchServedIds(today, shared));
  globalThis.localStorage = clientB;
  const picksB = dailyDrawIds(today, shrunk, DRAW_SEED_VERSION, await sketchServedIds(today, shared));
  assert.deepEqual(picksA, picksB);
  for (const id of repeated) assert.equal(picksB.includes(id), false, `${id} repeated for client B`);
  for (const id of served) assert.equal(picksA.includes(id), false, `${id} repeated for client A`);
});

test('after the pool loses entries, the next day still excludes every actually-served target', async () => {
  globalThis.localStorage = storageWith({});
  const dates = ['2026-11-14', '2026-11-15', '2026-11-16'];
  const servedByDay = dates.map((date) => dailyDrawIds(date, pool)); // dealt before the quarantine
  const served = servedByDay.flat();
  const next = '2026-11-17';
  // Replaying with today's pool alone forgets one of those served targets.
  assert.ok(dailyDrawIds(next, shrunk).some((id) => served.includes(id)), 'precondition: the replay alone repeats');
  const picks = dailyDrawIds(next, shrunk, DRAW_SEED_VERSION, await sketchServedIds(next, async () => served));
  assert.equal(picks.length, 5);
  for (const id of served) assert.equal(picks.includes(id), false, `${id} repeated on ${next}`);
});

test('a failed shared-history fetch falls back to the local served set instead of blocking', async () => {
  const yesterday = '2026-11-07';
  const local = ['country:1', 'country:2', 'country:3', 'country:4', 'state:US-5'];
  globalThis.localStorage = storageWith({ [yesterday]: { date: yesterday, targetIds: local, startedAt: Date.now() } });
  assert.deepEqual(await sketchServedIds('2026-11-08', async () => { throw new Error('offline'); }), local);
});

test('shared served history is fetched once per date with the client local date', async () => {
  const requests = [];
  globalThis.localStorage = {
    getItem: (key) => key === 'where-on-earth-account-v1' ? JSON.stringify({ sessionToken: 'tok', expiresAt: Date.now() + 60_000 }) : null,
    setItem() {},
  };
  globalThis.fetch = async (url) => {
    requests.push(url);
    return { ok: true, status: 200, json: async () => ({ date: '2026-12-08', targetIds: ['extent:orinoco-delta'] }) };
  };
  assert.deepEqual(await fetchSharedServedIds('2026-12-08'), ['extent:orinoco-delta']);
  assert.deepEqual(await fetchSharedServedIds('2026-12-08'), ['extent:orinoco-delta']);
  assert.equal(requests.length, 1);
  assert.match(requests[0], /\/v1\/daily\/draw\/recent-served\?date=2026-12-08$/);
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
