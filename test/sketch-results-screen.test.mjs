// The rebuilt Daily Sketch results screen (BRIEF-RESULTS-REBUILD.md,
// MOCKUP-RESULTS.html). The chip strip runs for real against a minimal DOM;
// draw-mode.js cannot load under node (it imports three via the browser
// import map), so its wiring is read from source, like draw-mode.test.mjs.
// scripts/capture-results-rebuild.mjs proves the flow in a browser with a
// POST count.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

globalThis.location ??= new URL('https://where-on.earth/');
const { chipStripLayout, drawStandingsRows, mountDrawFriendChips, mountDrawStandings, rankedRoundChips, RESULT_CHIPS_INLINE } = await import('../src/modes/daily-draw-friends.js');
const { displayRoundComponents } = await import('../src/game/draw-scoring.js');
const { friendDrawInkColor } = await import('../src/game/draw-ink.js');
const { BRIGHT_SEAL_DISCS, SEAL_DISC_COLORS } = await import('../src/account/seal-palette.js');

const modeSource = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const dailySource = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');

function body(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `${signature} not found`);
  let depth = 0;
  for (let index = source.indexOf(') {', start) + 2; index < source.length; index++) {
    if (source[index] === '{') depth++;
    if (source[index] === '}' && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`${signature} is unterminated`);
}

// Minimal DOM: createElement, append, replaceChildren, attributes, click
// listeners, and remove() that really detaches, so a closed sheet is gone.
function fakeDocument() {
  const element = () => ({
    children: [], listeners: {}, attributes: {}, parent: null,
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } },
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); },
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this); this.parent = null; },
  });
  return { createElement: () => element() };
}

const find = (node, test) => (test(node) ? node : (node.children || []).map((child) => find(child, test)).find(Boolean) || null);
const findAll = (node, test) => [...(test(node) ? [node] : []), ...(node.children || []).flatMap((child) => findAll(child, test))];
const chipsOf = (strip) => find(strip, (node) => node.className === 'draw-friend-chips')?.children || [];
const label = (chip) => (chip.className.includes('draw-friend-more') ? chip.textContent : `${chip.children[1].textContent} ${chip.children[2].textContent}`);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function friend(id, name, total, targetId = 'country:Italy', slot = 0) {
  return { friendId: id, displayName: name, seal: { initials: name[0] }, played: true, completedAt: 1, rounds: [{ slot, targetId, total }] };
}

function mountResults({ friends, ownTotal = 812, targetId = 'country:Italy', slot = 0, fetchRound, onDraw = () => {}, onScores = () => {}, onAll = null }) {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const sheetHost = document.createElement('div');
  const widget = mountDrawFriendChips({
    host, sheetHost, date: '2026-12-08', slot, targetId, targetName: 'Italy',
    ownRound: { total: ownTotal, location: 962, shape: 724, size: 768, points: [[12, 42]] },
    friends, ranked: true, ownInk: '#FF4D8D',
    renderDrawing: (points, round, ink) => onDraw({ points, ink }),
    renderScores: (round, who) => onScores({ total: round.total, who }),
    fetchRound,
    ...(onAll ? { renderAll: (people, selectedFriendId, reframe) => onAll({ ids: people.map((person) => (person.you ? 'you' : person.friendId)), selectedFriendId, reframe }) } : {}),
  });
  return { widget, host, sheetHost };
}

// --- Ranked chip order ------------------------------------------------------

test('You is ranked in place among the friends by this round score', () => {
  const rows = [{ friendId: 'ana', score: 905 }, { friendId: 'ben', score: 640 }, { friendId: 'cy', score: 588 }];
  assert.deepEqual(rankedRoundChips(rows, { you: true, score: 812 }).map((row) => row.friendId || 'you'), ['ana', 'you', 'ben', 'cy']);
  assert.deepEqual(rankedRoundChips(rows, { you: true, score: 990 }).map((row) => row.friendId || 'you'), ['you', 'ana', 'ben', 'cy']);
  assert.deepEqual(rankedRoundChips(rows, { you: true, score: 10 }).map((row) => row.friendId || 'you'), ['ana', 'ben', 'cy', 'you']);
  // A tie puts You first.
  assert.deepEqual(rankedRoundChips(rows, { you: true, score: 640 }).map((row) => row.friendId || 'you'), ['ana', 'you', 'ben', 'cy']);
});

test('the results strip renders the mockup order: Ana, You, Ben', () => {
  const { widget } = mountResults({ friends: [friend('ben', 'Ben', 640), friend('ana', 'Ana', 905)] });
  assert.deepEqual(chipsOf(widget.element).map(label), ['Ana 905', 'You 812', 'Ben 640']);
  assert.equal(find(widget.element, (node) => node.className === 'draw-friends-title'), null);
  // You is selected by default and wears the player's own ink.
  const you = chipsOf(widget.element)[1];
  assert.match(you.className, /is-selected/);
  assert.match(you.attributes.style, /^--ink:#FF4D8D;--seal-text:/);
});

test('the live reveal strip is unchanged: own chip first and plain, friends in their seal colour, no more chip', () => {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const widget = mountDrawFriendChips({
    host, date: '2026-12-08', slot: 0, targetId: 'country:Italy', ownRound: { total: 500, points: [] },
    friends: Array.from({ length: 9 }, (_, index) => friend(`f${index}`, `F${index}`, 900 - index)),
  });
  const chips = chipsOf(widget.element);
  assert.equal(chips.length, 10);
  assert.equal(label(chips[0]), 'You 500');
  assert.ok(chips.every((chip) => !chip.className.includes('draw-friend-more')));
  assert.equal(chips[0].attributes.style, undefined, 'your chip stays plain on the live reveal');
  assert.ok(chips.slice(1).every((chip) => /^--ink:#[0-9A-Fa-f]{6};--seal-text:#(?:ffffff|000000)$/.test(chip.attributes.style)));
});

// --- +N more threshold ------------------------------------------------------

test('six chips fit inline counting You; a seventh person brings a +N more chip', () => {
  assert.equal(RESULT_CHIPS_INLINE, 6);
  const people = (count) => Array.from({ length: count }, (_, index) => (index === 1 ? { you: true, score: 800 } : { friendId: `f${index}`, score: 900 - index }));
  assert.equal(chipStripLayout(people(6)).inline.length, 6);
  assert.deepEqual(chipStripLayout(people(6)).more, []);
  const seven = chipStripLayout(people(7));
  assert.equal(seven.inline.length, 6);
  assert.equal(seven.more.length, 1);
  const eight = chipStripLayout(people(8));
  assert.equal(eight.more.length, 2);
});

test('You stays inline when it ranks below the six-chip window', () => {
  const ranked = [...Array.from({ length: 8 }, (_, index) => ({ friendId: `f${index}`, score: 900 - index })), { you: true, score: 100 }];
  const layout = chipStripLayout(ranked);
  assert.equal(layout.inline.length, 6);
  assert.equal(layout.inline.at(-1).you, true);
  assert.deepEqual(layout.more.map((row) => row.friendId), ['f5', 'f6', 'f7']);
});

test('an 8-friend round shows six chips and +3 more; the sheet lists everyone and a pick swaps and closes it', async () => {
  const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];
  const scores = [905, 880, 860, 840, 830, 433, 380, 300];
  const fetched = [];
  const drawn = [];
  const shown = [];
  const { widget, sheetHost } = mountResults({
    friends: names.map((name, index) => friend(name.toLowerCase(), name, scores[index])),
    ownTotal: 812,
    fetchRound: async (date, friendId, slot, targetId) => {
      fetched.push(friendId);
      return { targetId, round: { slot, points: [[13, 43]], location: 900, shape: 500, size: 400, total: 433 } };
    },
    onDraw: (value) => drawn.push(value),
    onScores: (value) => shown.push(value),
  });
  const chips = chipsOf(widget.element);
  assert.deepEqual(chips.map(label), ['Ana 905', 'Ben 880', 'Cy 860', 'Dee 840', 'Eli 830', 'You 812', '+3 more']);
  assert.equal(fetched.length, 0, 'nothing preloads');

  await chips.at(-1).listeners.click();
  const sheet = sheetHost.children[0];
  assert.equal(sheet.className, 'draw-sheet-layer');
  const rows = findAll(sheet, (node) => node.className?.startsWith('draw-sheet-row'));
  assert.equal(rows.length, 9, 'everyone who drew the round, You included');
  assert.equal(find(sheet, (node) => node.className === 'draw-sheet-title').textContent, 'Italy · everyone who drew it today (9)');
  assert.match(rows[5].className, /is-on/, 'You is the selected row');
  // Close control is a compact X icon (standing rule).
  const close = find(sheet, (node) => node.className === 'icon-close draw-sheet-close');
  assert.equal(close.textContent, '×');

  const fay = rows[6];
  await fay.listeners.click();
  await settle();
  assert.equal(sheetHost.children.length, 0, 'picking closes the sheet');
  assert.deepEqual(fetched, ['fay'], 'only the picked friend round is fetched');
  const fayInk = fay.attributes.style.match(/--ink:([^;]+)/)[1];
  assert.deepEqual(drawn.at(-1), { points: [[13, 43]], ink: fayInk });
  assert.deepEqual(shown.at(-1), { total: 433, who: { name: 'Fay', ink: fayInk } });
  // Fay sits behind +N more: the more chip wears her ink as selected.
  const more = chipsOf(widget.element).at(-1);
  assert.match(more.className, /is-selected/);
  assert.equal(more.attributes.style, `--ink:${fayInk}`);

  // Back to You from the sheet: own drawing in own ink, own scores.
  await chipsOf(widget.element).at(-1).listeners.click();
  const youRow = findAll(sheetHost.children[0], (node) => node.className?.startsWith('draw-sheet-row'))[5];
  youRow.listeners.click();
  assert.deepEqual(drawn.at(-1), { points: [[12, 42]], ink: '#FF4D8D' });
  assert.equal(shown.at(-1).who.name, 'You');
  assert.equal(widget.selection.selectedFriendId, null);
});

// --- Top-friends pins in the +N sheet (BRIEF-TOP-FRIENDS-PICKER.md) ----------

test('the +N sheet pins friends into the one stored list, refuses a sixth with a note, and unpins', async () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => (key === 'where-on-earth-account-v1'
      ? JSON.stringify({ accountId: 'pin-test', sessionToken: 'tok', expiresAt: Date.now() + 60_000 })
      : null),
    setItem() {},
  };
  const writes = [];
  const painted = [];
  globalThis.fetch = async (url, init = {}) => {
    assert.equal(String(url), 'https://api.where-on.earth/v1/friends/profile');
    assert.equal(init.method, 'POST');
    const { topFriendIds } = JSON.parse(init.body);
    writes.push(topFriendIds);
    return { ok: true, status: 200, json: async () => ({ me: { displayName: 'You', sharePins: true, topFriendIds } }) };
  };
  const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'];
  const { widget, sheetHost } = mountResults({
    friends: names.map((name, index) => friend(name.toLowerCase(), name, 900 - index * 50)),
    fetchRound: async (date, friendId, slot, targetId) => ({ targetId, round: { slot, points: [[1, 1]], total: 500 } }),
    onAll: (value) => painted.push(value),
  });
  await settle();
  await chipsOf(widget.element).at(-1).listeners.click();
  const sheet = sheetHost.children[0];
  const pins = findAll(sheet, (node) => node.className?.includes('friend-pin-toggle'));
  assert.equal(pins.length, 6, 'one toggle per friend row, none on You');

  // Pin the lowest-ranked friends first: the pins now outrank Ana.
  for (const pin of [pins[5], pins[4], pins[3], pins[2], pins[1]]) await pin.listeners.click();
  assert.deepEqual(writes.at(-1), ['fay', 'eli', 'dee', 'cy', 'ben'], 'pinning appends in pin order');
  assert.equal(painted.length, 6, 'each pin repaints the current view');
  assert.equal(painted.at(-1).reframe, true);

  await pins[0].listeners.click();
  assert.equal(writes.length, 5, 'a sixth pin is refused, not written');
  const note = findAll(sheet, (node) => node.className === 'friend-pin-note').find((node) => !node.hidden);
  assert.equal(note.textContent, 'Up to 5 top friends. Unpin one first.');

  await pins[5].listeners.click();
  assert.deepEqual(writes.at(-1), ['eli', 'dee', 'cy', 'ben'], 'unpinning removes from the same list');
  assert.match(pins[5].className, /^friend-pin-toggle$/);
  assert.equal(painted.length, 7, 'the unpin repaints too');
  globalThis.localStorage = previous;
});

test('signed out, the +N sheet shows no pin toggle', async () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'];
  const { widget, sheetHost } = mountResults({ friends: names.map((name, index) => friend(name.toLowerCase(), name, 900 - index * 50)) });
  await chipsOf(widget.element).at(-1).listeners.click();
  assert.equal(findAll(sheetHost.children[0], (node) => node.className?.includes('friend-pin-toggle')).length, 0);
  globalThis.localStorage = previous;
});

// --- Inks -------------------------------------------------------------------

test('a friend ink is their seal disc; a payload without one gets the stable bright default', () => {
  assert.equal(friendDrawInkColor({ friendId: 'ana', seal: { disc: 'green' } }), SEAL_DISC_COLORS.green);
  const bright = BRIGHT_SEAL_DISCS.map((disc) => SEAL_DISC_COLORS[disc]);
  const first = friendDrawInkColor({ friendId: 'ana' });
  assert.equal(friendDrawInkColor({ friendId: 'ana' }), first, 'stable for the same account');
  assert.ok(bright.includes(first));
  const many = new Set(Array.from({ length: 24 }, (_, index) => friendDrawInkColor({ friendId: `f${index}` })));
  assert.ok(many.size >= 5, 'defaults spread over the bright discs, not everyone one colour');
});

test('a swapped friend drawing is painted in their chip ink', async () => {
  const drawn = [];
  const { widget } = mountResults({
    friends: [friend('ana', 'Ana', 905)],
    fetchRound: async (date, friendId, slot, targetId) => ({ targetId, round: { slot, points: [[1, 2]], total: 905 } }),
    onDraw: (value) => drawn.push(value),
  });
  const ana = chipsOf(widget.element)[0];
  await ana.listeners.click();
  assert.equal(drawn.at(-1).ink, ana.attributes.style.match(/--ink:([^;]+)/)[1]);
  const selected = chipsOf(widget.element)[0];
  assert.match(selected.className, /has-ink is-selected/);
});

// --- Target pairing on the rebuilt screen (Sean and Thadd, 2026-12-08) --------

const SEAN = ['country:United Arab Emirates', 'country:Lithuania', 'extent:lake-erie', 'extent:black-sea', 'extent:kola-peninsula'];
const THADD = {
  friendId: 'thadd', displayName: 'Thadd', seal: { initials: 'T' }, played: true, completedAt: 1, total: 3620,
  rounds: [
    { slot: 0, targetId: 'extent:orinoco-delta', total: 700 },
    { slot: 1, targetId: 'country:United Arab Emirates', total: 810 },
    { slot: 2, targetId: 'country:Lithuania', total: 620 },
    { slot: 3, targetId: 'extent:lake-erie', total: 940 },
    { slot: 4, targetId: 'extent:black-sea', total: 555 },
  ],
};

test('the rebuilt strip pairs Thadd by target on every shared round and is empty on Kola', async () => {
  const expected = [810, 620, 940, 555];
  for (const [slot, targetId] of SEAN.slice(0, 4).entries()) {
    const requests = [];
    const { widget } = mountResults({
      friends: [THADD], slot, targetId, ownTotal: 700,
      fetchRound: async (date, friendId, friendSlot, target) => { requests.push([friendSlot, target]); return { targetId: target, round: { slot: friendSlot, points: [[0, 0]], total: expected[slot] } }; },
    });
    const thadd = chipsOf(widget.element).find((chip) => chip.children[1]?.textContent === 'Thadd');
    assert.ok(thadd, `${targetId}: Thadd has a chip`);
    assert.equal(thadd.children[2].textContent, String(expected[slot]));
    await thadd.listeners.click();
    assert.deepEqual(requests, [[slot + 1, targetId]], `${targetId}: fetched by target at Thadd's own slot`);
  }
  const kola = mountResults({ friends: [THADD], slot: 4, targetId: SEAN[4], fetchRound: async () => assert.fail('no fetch for a round Thadd never drew') });
  assert.equal(chipsOf(kola.widget.element).length, 0);
  assert.equal(find(kola.widget.element, (node) => node.className === 'draw-friends-empty').textContent, 'No friends have played this round yet');
  // Thadd is a friend, so the zero-friends invite does not show.
  assert.equal(find(kola.widget.element, (node) => node.className?.includes('draw-friends-invite')), null);
});

test('friendRoundMatchesTarget stays the final guard on the rebuilt strip', async () => {
  const drawn = [];
  const { widget } = mountResults({
    friends: [{ ...friend('thadd', 'Thadd', 700), rounds: [{ slot: 0, total: 700 }] }], // older summary, no targetId
    targetId: SEAN[0],
    fetchRound: async () => ({ targetId: 'extent:orinoco-delta', round: { slot: 0, points: [[-61, 9]], total: 700 } }),
    onDraw: (value) => drawn.push(value),
  });
  const thadd = chipsOf(widget.element).find((chip) => chip.children[1]?.textContent === 'Thadd');
  await thadd.listeners.click();
  assert.deepEqual(drawn.map((item) => item.points), [[[12, 42]]], 'only the player drawing was rendered');
  assert.equal(chipsOf(widget.element).length, 0, 'the non-comparable friend left the strip');
});

// --- Zero POSTs across review -----------------------------------------------

test('reviewing chips, the +N sheet, and You makes only GET requests', async () => {
  globalThis.localStorage = {
    getItem: (key) => (key === 'where-on-earth-account-v1' ? JSON.stringify({ sessionToken: 'tok', expiresAt: Date.now() + 60_000 }) : null),
    setItem() {},
  };
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    requests.push(`${init.method || 'GET'} ${url}`);
    const query = new URL(url).searchParams;
    return { ok: true, status: 200, json: async () => ({ targetId: query.get('target'), round: { slot: Number(query.get('slot')), points: [[1, 1]], total: 500 } }) };
  };
  const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];
  const { widget, sheetHost } = mountResults({ friends: names.map((name, index) => friend(name.toLowerCase(), name, 900 - index * 50)), ownTotal: 10 });
  await chipsOf(widget.element)[0].listeners.click(); // Ana
  await chipsOf(widget.element).find((chip) => chip.children[1]?.textContent === 'You').listeners.click();
  chipsOf(widget.element).at(-1).listeners.click(); // +N more
  const rows = findAll(sheetHost.children[0], (node) => node.className?.startsWith('draw-sheet-row'));
  await rows[7].listeners.click(); // Hal, behind the window
  await settle();
  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => request.startsWith('GET ') && request.includes('/v1/daily/draw/friend-round?')), requests.join('\n'));
  assert.equal(requests.filter((request) => !request.startsWith('GET ')).length, 0);
});

const SIDE_EFFECTS = /onRound|onResults|saveDailyDrawSession|saveAttempt|finishStreak|awardSketchPostcards|safeSetItem|completionNotified|sketch-progression-award|showResults/;

test('switching rounds, the card, the chips and the sheets fire no save, streak, XP or postcard side effect', () => {
  for (const name of ['function showResultRound(', 'function renderResultPills(', 'function renderResultCard(', 'function mountRoundFriends(', 'function renderRoundDrawing(', 'function renderStandings(', 'function showStandings(', 'function openGlobe(', 'function isShowingRound(']) {
    assert.doesNotMatch(body(modeSource, name), SIDE_EFFECTS, name);
  }
  const init = body(modeSource, 'export function initDrawMode(');
  const pills = init.slice(init.indexOf("ui.resultRounds.addEventListener('click'"), init.indexOf("ui.again.addEventListener"));
  assert.match(pills, /showResultRound\(Number\(pill\.dataset\.slot\)\)/);
  assert.match(pills, /ui\.roundsSheet\.hidden = false;/);
  assert.match(pills, /ui\.roundsSheet\.hidden = true;/);
  assert.doesNotMatch(pills, SIDE_EFFECTS);
  // Completion fires once per session, from showResults only.
  assert.equal(modeSource.match(/dailySession\.onResults\?\./g).length, 1);
  assert.match(body(modeSource, 'function showResults('), /if \(dailySession && !dailySession\.completionNotified\) \{\s*dailySession\.completionNotified = true;/);
});

// --- Screen wiring ----------------------------------------------------------

test('results open on the last round played and paint through the shared helpers', () => {
  const show = body(modeSource, 'function showResults(');
  assert.match(show, /showResultRound\(Number\(results\.at\(-1\)\?\.slot \?\? 0\)\)/);
  assert.match(show, /beginDrawResults\(\);/);
  assert.doesNotMatch(modeSource, /inkFor|createDrawInkAssigner/);
  const round = body(modeSource, 'function showResultRound(');
  assert.match(round, /host\.clearReveal\(\);/);
  assert.match(round, /renderResultCard\(entry, entry\.score\);/);
  assert.match(round, /showTruth\(entry\.target, \(\) => \{\}\);\s*\/\/ [^\n]*\n\s*renderAllRoundDrawings\(entry, \[\{ you: true, points: entry\.points \|\| \[\], ink: drawInkColor\(\) \}\]\);/);
  assert.match(round, /mountRoundFriends\(entry, true\);/);
  assert.match(body(modeSource, 'function renderResultCard('), /renderRoundScores\(score, \{ components: ui\.resultComponents \}, true\)/);
  // One chip mount for the live reveal and the results card, never a fork.
  assert.equal(modeSource.match(/mountDrawFriendChips\(/g).length, 1);
  assert.match(body(modeSource, 'function mountRoundFriends('), /const slot = Number\(entry\.slot\);/);
  // The live reveal mounts chips through finishDrawReveal, the one finish
  // both the normal and antipodal reveal paths share.
  assert.match(body(modeSource, 'function finishDrawReveal('), /mountRoundFriends\(entry\)/);
  assert.equal(body(modeSource, 'function reveal(').match(/finishDrawReveal\(target, stroke, score\)/g).length, 2);
});

test('the reveal and the results both paint all drawings; only the reveal skips the mount reframe', () => {
  const mount = body(modeSource, 'function mountRoundFriends(');
  assert.match(mount, /renderAll: \(people, selectedFriendId, reframe\) => renderAllRoundDrawings\(entry, people, selectedFriendId, reframe\)/);
  assert.match(mount, /ownInk: drawInkColor\(\)/);
  assert.match(mount, /\.\.\.\(resultsCard\s*\? \{ ranked: true, sheetHost: ui\.results, targetName: entry\.target\?\.name \}\s*: \{ reframeOnLoad: false \}\)/);
  // The painted window reads the one pin cache, loaded before the chips mount.
  assert.match(mount, /loadTopFriends\(\)/);
  assert.match(body(modeSource, 'function renderAllRoundDrawings('), /roundDrawingLayers\(people, selectedFriendId, ownDrawSealInitials\(\), cachedTopFriendIds\(\)\)/);
  // The live reveal is the mount without the results card; the results mount keeps it.
  assert.match(body(modeSource, 'function finishDrawReveal('), /mountRoundFriends\(entry\)/);
  assert.match(body(modeSource, 'function showResultRound('), /mountRoundFriends\(entry, true\)/);
  // One shared load path for both screens, and only the mount paint can skip the reframe.
  const friendsSource = readFileSync(new URL('../src/modes/daily-draw-friends.js', import.meta.url), 'utf8');
  assert.match(friendsSource, /if \(!renderAll \|\| !rows\.length\) return;/);
  assert.match(friendsSource, /paintAll\(reframeOnLoad && !selection\.selectedFriendId && loadingId === null\)/);
});

test('the separate round viewer is retired: no list-to-viewer screen, no Back to results', () => {
  assert.doesNotMatch(modeSource, /openRoundViewer|closeRoundViewer|viewingSlot|Back to results|draw-result-round"/);
  assert.doesNotMatch(interactionSource, /beginDrawReview/);
  assert.doesNotMatch(pageSource, /draw-result-round"|<div class="results-card glass"><button class="icon-close home-nav finished-home-nav" type="button">×<\/button><p id="draw-result-label"/);
  assert.match(body(modeSource, 'export function initDrawMode('), /ui\.next\.addEventListener\('click', nextRound\);/);
});

test('the results screen markup follows the mockup: header with X, round pills, one card, All rounds sheet', () => {
  const screen = pageSource.slice(pageSource.indexOf('<section id="draw-results"'), pageSource.indexOf('<div id="hud">'));
  assert.match(screen, /<header class="draw-results-head result-line glass"><p class="result-score"><span id="draw-result-label">Sketch<\/span> · <b id="draw-result-score">0<\/b><\/p>/);
  const header = screen.slice(0, screen.indexOf('</header>'));
  assert.doesNotMatch(header, /\/ 5,000|Score|eyebrow/);
  assert.doesNotMatch(screen, /draw-result-who/);
  assert.match(screen, /<button class="icon-close home-nav finished-home-nav" type="button">×<\/button><\/header>/);
  assert.match(screen, /<nav id="draw-result-rounds" class="draw-result-rounds" aria-label="Rounds"><\/nav>/);
  assert.match(screen, /<button id="draw-share" class="primary" type="button" hidden>Share result<\/button>/);
  assert.match(screen, /<button id="draw-all-rounds" class="review-pill" type="button">All rounds<\/button>/);
  assert.match(screen, /<button class="icon-close draw-sheet-close" type="button" aria-label="Close all rounds" data-sheet-close>×<\/button>/);
  assert.match(screen, /<div id="draw-result-friends"><\/div>\s*<ol id="draw-result-list"/);
  assert.match(body(modeSource, 'function showResults('), /ui\.resultLabel\.textContent = 'Sketch'/);
  assert.match(body(modeSource, 'function showResults('), /ui\.resultBest\.textContent = dailySession \? streakText\(\)/);
});

test('a swapped drawing holds across frames and camera moves on the results screen', () => {
  const refresh = body(interactionSource, 'export function refreshDrawPreview(');
  assert.ok(refresh.indexOf('storedVectors') < refresh.indexOf('completed'), 'stored drawing takes precedence over the live stroke');
  assert.match(refresh, /if \(storedVectors && \['draw-reveal', 'draw-results'\]\.includes\(state\.gameMode\)\)/);
  assert.match(body(interactionSource, 'function renderPath('), /const ink = \(storedVectors && storedInk\) \|\| drawInkColor\(\);/);
  assert.match(body(interactionSource, 'export function renderStoredDrawPath('), /storedVectors = vectors\.length \? vectors : null;\s*storedInk = ink;/);
  assert.match(body(interactionSource, 'function clear('), /storedVectors = null; storedInk = null;/);
  assert.match(body(interactionSource, 'export function endDrawInteraction('), /storedVectors = null; storedInk = null;/);
  assert.match(body(modeSource, 'function showResults('), /state\.gameMode = 'draw-results'/);
});

// --- Stored-round card captions ---------------------------------------------

function loadRenderRoundScores() {
  const line = body(modeSource, 'function componentLine(');
  const scores = body(modeSource, 'function renderRoundScores(');
  return new Function('displayRoundComponents', 'ui', `${line}\n${scores}\nreturn renderRoundScores;`);
}

test('the results card renders one quiet component line with no repeated similarity copy', () => {
  const card = { components: { innerHTML: '' } };
  const render = loadRenderRoundScores()(displayRoundComponents, {});
  render({ location: 962, shape: 724, size: 768, total: 812 }, card, true);
  assert.equal(card.components.innerHTML, '<li>Location 962 · Shape 724 · Size 768</li>');
  assert.doesNotMatch(card.components.innerHTML, /similarity|km|larger|smaller|<small>/);
  // A legacy pre-scaled local copy is unscaled first: 290 of 350 is Shape 829.
  render({ location: 380, shape: 290, size: 190, total: 860 }, card, true);
  assert.match(card.components.innerHTML, /Shape 829/);
});

test('the live reveal card keeps its stored-round captions (results card only is decluttered)', () => {
  const card = { components: { innerHTML: '' }, score: { textContent: '' } };
  const render = loadRenderRoundScores()(displayRoundComponents, {});
  render({ location: 962, shape: 724, size: 768, total: 812 }, card);
  assert.match(card.components.innerHTML, /<span>Shape<\/span><strong>724<\/strong><small>72% similarity<\/small>/);
  assert.equal(card.score.textContent, 812);
});

// --- The reveal draws the scored silhouette ---------------------------------
// The Sketch truth reveal must draw the ring the player was scored on
// (target.silhouette), not the full country border: Draw v2 decision #4,
// pulled forward by Sean on 2026-12-14 after The Outback and Australia.

const outlinesSource = readFileSync(new URL('../src/globe/outlines.js', import.meta.url), 'utf8');
const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

function loadShowTruth() {
  const truth = body(modeSource, 'function showTruth(');
  return new Function('host', 'vectorToLonLat', `${truth}; return showTruth;`);
}

function truthHost() {
  const calls = [];
  return {
    calls,
    host: {
      showSilhouetteOutline: (...args) => calls.push(['silhouette', ...args]),
      showCountryOutline: (...args) => calls.push(['country', ...args]),
      showRegionOutline: (...args) => calls.push(['region', ...args]),
      showExtentOutline: (...args) => calls.push(['extent', ...args]),
    },
  };
}

test('showTruth draws the scored silhouette for country, state and extent targets, never a full outline', () => {
  const silhouette = [[113, -22], [129, -32], [145, -38], [153, -28], [113, -22]];
  const inTasmania = ([lng, lat]) => lng > 143 && lng < 149 && lat < -39 && lat > -44;
  const { host, calls } = truthHost();
  const showTruth = loadShowTruth()(host, () => [0, 0]);
  for (const target of [
    { id: 'country:Australia', source: 'country', country: 'Australia', centroid: [1, 0, 0] },
    { id: 'state:prince-edward-island', source: 'state', country: 'Canada', stateCode: 'PE', centroid: [1, 0, 0] },
    { id: 'extent:lake-erie', source: 'extent', centroid: [1, 0, 0] },
  ]) {
    calls.length = 0;
    showTruth({ ...target, silhouette }, () => {});
    assert.equal(calls.length, 1, `${target.id}: one truth outline`);
    assert.equal(calls[0][0], 'silhouette', `${target.id}: through the silhouette seam`);
    assert.equal(calls[0][1], silhouette, `${target.id}: the scored ring, unchanged`);
    if (target.id === 'country:Australia') assert.ok(!calls[0][1].some(inTasmania), 'Australia: no Tasmania-box points');
  }
});

test('showTruth falls back to the full outline, console only, when the silhouette is missing or empty', () => {
  const { host, calls } = truthHost();
  const showTruth = loadShowTruth()(host, () => [12, 42]);
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args);
  try {
    showTruth({ id: 'extent:lake-erie', source: 'extent', centroid: [1, 0, 0] }, () => {});
    showTruth({ id: 'country:Australia', source: 'country', country: 'Australia', centroid: [1, 0, 0], silhouette: [] }, () => {});
  } finally {
    console.warn = original;
  }
  assert.deepEqual(calls.map(([kind]) => kind), ['extent', 'country']);
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every(([first]) => /^\[draw\] target has no silhouette/.test(first)));
});

function loadShowSilhouetteOutline() {
  const helper = outlinesSource.slice(
    outlinesSource.indexOf('export const RING_CLOSE_EPS'),
    outlinesSource.indexOf('export function showSilhouetteOutline('),
  ).replace(/export /g, '');
  const outline = body(outlinesSource, 'export function showSilhouetteOutline(').replace('export ', '');
  return new Function('placeDrawnOutline', `${helper}${outline}; return showSilhouetteOutline;`);
}

const ringSegments = (line) => line.length - 1;

test('the silhouette reveal accepts one ring or a ring list and completes on empty geometry', () => {
  const placed = [];
  const show = loadShowSilhouetteOutline()((lines, fade, onComplete) => placed.push({ lines, fade, onComplete }));
  const ring = [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]];
  const second = [[5, 5], [5.1, 5], [5.1, 5.1]];
  const ringClosed = [...ring, ring[0]];
  const secondClosed = [...second, second[0]];
  show(ring, true, 'done');
  show([ring, second], false);
  show([[1, 1], [2, 2]], true);
  show([], false);
  show(undefined, false);
  assert.deepEqual(placed, [
    { lines: [ringClosed], fade: true, onComplete: 'done' },
    { lines: [ringClosed, secondClosed], fade: false, onComplete: undefined },
    { lines: [], fade: true, onComplete: undefined },
    { lines: [], fade: false, onComplete: undefined },
    { lines: [], fade: false, onComplete: undefined },
  ]);
});

test('a small-gap silhouette ring gains its closing segment; an already-closed ring does not', () => {
  const placed = [];
  const show = loadShowSilhouetteOutline()((lines) => placed.push(lines));
  const open = [[-96.4536, 43.5001], [-96.4536, 43.4], [-96.35, 43.4], [-96.35, 43.501]];
  const closed = [...open, open[0]];
  show(open, false);
  show(closed, false);
  assert.equal(placed[0][0].length, open.length + 1, 'open ring repeats its first point');
  assert.deepEqual(placed[0][0][placed[0][0].length - 1], open[0]);
  assert.equal(ringSegments(placed[0][0]), open.length, 'segment count includes the last-to-first pair');
  assert.equal(placed[1][0].length, closed.length, 'already-closed ring is unchanged');
  assert.equal(ringSegments(placed[1][0]), closed.length - 1);
});

test('a large-gap silhouette trace does not gain a fake closing chord', () => {
  const placed = [];
  const show = loadShowSilhouetteOutline()((lines) => placed.push(lines));
  const trace = [[124, 40], [128, 43.2], [130.7808, 42.4534]];
  show(trace, false);
  assert.deepEqual(placed[0][0], trace);
});

test('an Iowa-sized open trace is left open instead of gaining a false border', () => {
  const placed = [];
  const show = loadShowSilhouetteOutline()((lines) => placed.push(lines));
  const NW = [-96.45, 43.5];
  const SW = [-96.45, 40.375];
  const SE = [-91.25, 40.375];
  const NE = [-91.25, 43.5];
  show([NW, SW, SE, NE], false);
  const ring = placed[0][0];
  assert.equal(ring.length, 4);
  assert.equal(ringSegments(ring), 3, 'the long north chord is not drawn');
});

test('extent lines and scored silhouettes share one drawn-outline path', () => {
  assert.match(body(outlinesSource, 'export function showExtentOutline('), /placeDrawnOutline\(extentLines\(item\), fade, onComplete\)/);
  const place = body(outlinesSource, 'function placeDrawnOutline(');
  assert.match(place, /buildCountryOutline\(lines, DRAWN_OUTLINE_LAYERS\)/);
  assert.match(place, /extentOutline = \{ \.\.\.built, reveal: fade \? 0 : 1, draw: true, onComplete \}/);
  assert.equal(outlinesSource.match(/buildCountryOutline\(/g).length, 4, 'country, region and the one drawn path are the only builders');
});

test('the Sketch answer outline is full strength, not the quiet 0.30 border hairline', () => {
  const layers = outlinesSource.match(/export const DRAWN_OUTLINE_LAYERS = \[([\s\S]*?)\];/)[1];
  assert.match(layers, /color: TRUTH_COLOR/);
  assert.match(layers, /opacity: 1\b/);
  assert.match(layers, /width: 1\.6/);
  assert.doesNotMatch(body(outlinesSource, 'function placeDrawnOutline('), /COUNTRY_LAYERS/);
  assert.match(body(outlinesSource, 'export function buildCountryOutline('), /layers\.map\(/);
  assert.match(outlinesSource, /export function buildCountryOutline\(lines, layers = COUNTRY_LAYERS\)/);
});

test('the mode host exposes the silhouette seam to draw mode', () => {
  assert.match(mainSource, /import \{[^}]*showSilhouetteOutline[^}]*\} from '\.\/globe\/outlines\.js'/);
  const hostBlock = mainSource.slice(mainSource.indexOf('const modeHost ='), mainSource.indexOf('initEndless(modeHost)'));
  assert.match(hostBlock, /\bshowSilhouetteOutline,/);
});

// --- Standings first (BRIEF-RESULTS-STANDINGS.md, Option 1) ------------------
// The daily results open on the standings card: every completed player ranked
// by total, the winner gilded, five round numerals per row that each open the
// globe view at that round with that player selected. The pure row model and
// the DOM mount run for real; draw-mode.js's wiring is read from source.

const TARGETS = ['country:andes', 'country:colorado', 'country:france', 'country:madagascar', 'extent:sahara'];

function standingsFriend(id, name, total, scores, completedAt = 1) {
  return {
    friendId: id, displayName: name, played: true, completedAt, total,
    seal: { disc: 'red', initials: name[0] },
    rounds: scores.map((score, slot) => ({ slot, targetId: TARGETS[slot], total: score })),
  };
}

const OWN_STANDINGS = {
  displayName: 'You', seal: { initials: 'SG' }, total: 3466,
  rounds: [669, 570, 705, 960, 562].map((total, slot) => ({ slot, total })),
};
const STAND_THADD = standingsFriend('thadd', 'Thadd', 3678, [590, 768, 812, 901, 607], 2);
const STAND_GABE = standingsFriend('gabe', 'Gabe', 3102, [512, 601, 655, 845, 489], 3);

function mountStandingsDom(rows, ownInk = '#FF4D8D') {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const taps = [];
  mountDrawStandings({ host, rows, onPick: (pick) => taps.push(pick), ownInk });
  return { host, taps };
}

test('the standings rank every completed player by total, the winner first', () => {
  const rows = drawStandingsRows({ own: OWN_STANDINGS, friends: [STAND_GABE, STAND_THADD], targets: TARGETS });
  assert.deepEqual(rows.map((row) => [row.rank, row.name, row.total]), [[1, 'Thadd', 3678], [2, 'You', 3466], [3, 'Gabe', 3102]]);
  // A friend mid-game is not ranked with a partial total.
  const partial = drawStandingsRows({ own: OWN_STANDINGS, friends: [{ friendId: 'mid', played: false, total: 900, rounds: [] }], targets: TARGETS });
  assert.deepEqual(partial.map((row) => row.name), ['You']);
});

test('a tie puts You first, as the round strip does', () => {
  const rows = drawStandingsRows({ own: { ...OWN_STANDINGS, total: 3102 }, friends: [STAND_GABE], targets: TARGETS });
  assert.deepEqual(rows.map((row) => row.name), ['You', 'Gabe']);
});

test('each row carries five round scores in round order, paired by target', () => {
  // Thadd's day was dealt in a different order: his round for TARGETS[0]
  // sits at slot 3, and the columns still line up with everyone else's.
  const thadd = {
    ...STAND_THADD,
    rounds: [
      { slot: 0, targetId: TARGETS[3], total: 901 },
      { slot: 1, targetId: TARGETS[1], total: 768 },
      { slot: 2, targetId: TARGETS[4], total: 607 },
      { slot: 3, targetId: TARGETS[0], total: 590 },
      { slot: 4, targetId: TARGETS[2], total: 812 },
    ],
  };
  const [row] = drawStandingsRows({ own: null, friends: [thadd], targets: TARGETS });
  assert.deepEqual(row.rounds, [590, 768, 812, 901, 607]);
  // A round the friend never drew is a gap, never a zero.
  const short = { ...thadd, total: 590, rounds: [{ slot: 3, targetId: TARGETS[0], total: 590 }] };
  assert.deepEqual(drawStandingsRows({ own: null, friends: [short], targets: TARGETS })[0].rounds, [590, null, null, null, null]);
});

test('the best score of each round is flagged for the highlight', () => {
  const rows = drawStandingsRows({ own: OWN_STANDINGS, friends: [STAND_THADD], targets: TARGETS });
  assert.deepEqual(rows.find((row) => row.you).best, [true, false, false, true, false]);
  assert.deepEqual(rows.find((row) => row.name === 'Thadd').best, [false, true, true, false, true]);
});

test('the solo case renders: no completed friend, the standings show You alone', () => {
  const rows = drawStandingsRows({ own: OWN_STANDINGS, friends: [], targets: TARGETS });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].rank, rows[0].name, rows[0].you], [1, 'You', true]);
  const { host } = mountStandingsDom(rows);
  assert.equal(host.children.length, 1);
  // KS1: no one-row victory. Your row is a plain highlighted row; the note
  // beneath it lives in the sheet (see the board tests).
  assert.equal(host.children[0].className, 'draw-standings-row draw-board-row you');
  assert.doesNotMatch(host.children[0].className, /is-winner/);
});

test('the winner row wears the mockup gold treatment and its seal the player colour', () => {
  // Mockup B: no gilded winner card, no WINNER tag. Every row is the same flat
  // line; only the seal keeps the player colour (a flat disc), per KS3.
  const rows = drawStandingsRows({ own: OWN_STANDINGS, friends: [STAND_THADD, STAND_GABE], targets: TARGETS });
  const { host } = mountStandingsDom(rows);
  const [first, you] = host.children;
  assert.equal(first.className, 'draw-standings-row draw-board-row');
  assert.equal(you.className, 'draw-standings-row draw-board-row you');
  assert.doesNotMatch(first.className, /is-winner/);
  assert.equal(find(first, (node) => node.className === 'ft-rank').textContent, '1');
  assert.equal(find(first, (node) => node.className === 'draw-board-name').textContent, 'Thadd');
  assert.equal(find(first, (node) => node.className === 'draw-board-name').children.length, 0, 'no WINNER tag inside the name');
  assert.equal(find(first, (node) => node.className === 'ft-score').textContent, '3,678');
  const firstSeal = find(first, (node) => node.className?.includes('draw-standings-seal'));
  assert.match(firstSeal.attributes.style, /^--ink:#D9302A;--seal-text:/, "Thadd's seal disc");
  assert.equal(firstSeal.textContent, 'T', 'one initial on the flat disc');
  const youSeal = find(you, (node) => node.className?.includes('draw-standings-seal'));
  assert.match(youSeal.attributes.style, /^--ink:#FF4D8D;--seal-text:/, 'your own ink');
});

test('a row is not a button: only its five numerals navigate, at that round with that player', () => {
  const rows = drawStandingsRows({ own: OWN_STANDINGS, friends: [STAND_THADD], targets: TARGETS });
  const { host, taps } = mountStandingsDom(rows);
  assert.equal(host.children.length, 2);
  const cellsOf = (item) => item.children.filter((node) => node.className?.startsWith('draw-board-cell'));
  for (const item of host.children) {
    assert.equal(item.listeners.click, undefined, 'tapping the row does nothing');
    const cells = cellsOf(item);
    assert.equal(cells.length, 5, 'five round numerals per row');
    assert.ok(cells.every((cell) => typeof cell.listeners.click === 'function'));
  }
  cellsOf(host.children[0])[2].listeners.click();
  assert.deepEqual(taps, [{ slot: 2, friendId: 'thadd' }]);
  cellsOf(host.children[1])[0].listeners.click();
  assert.deepEqual(taps.at(-1), { slot: 0, friendId: null }, 'You enters as null friendId');
  // A round with no comparable score is a disabled dash, not a tappable zero.
  const short = { ...STAND_THADD, total: 590, rounds: [{ slot: 0, targetId: TARGETS[0], total: 590 }] };
  const solo = mountStandingsDom(drawStandingsRows({ own: null, friends: [short], targets: TARGETS }));
  const cells = cellsOf(solo.host.children[0]);
  assert.deepEqual(cells.map((cell) => cell.textContent), ['590', '–', '–', '–', '–']);
  assert.deepEqual(cells.map((cell) => Boolean(cell.disabled)), [false, true, true, true, true]);
  cells[1].listeners.click();
  assert.deepEqual(solo.taps, [], 'a dash never navigates');
});

test('pickFriend runs the same pick a chip tap does: selection, scores and a reframe', async () => {
  const painted = [];
  const scored = [];
  const { widget } = mountResults({
    friends: [friend('ana', 'Ana', 905)],
    fetchRound: async (date, friendId, slot, targetId) => ({ targetId, round: { slot, points: [[13, 43]], total: 905 } }),
    onAll: (value) => painted.push(value),
    onScores: (value) => scored.push(value),
  });
  await settle();
  await widget.pickFriend('ana');
  assert.equal(widget.selection.selectedFriendId, 'ana');
  assert.equal(scored.at(-1).who.name, 'Ana');
  assert.equal(painted.at(-1).selectedFriendId, 'ana');
  assert.equal(painted.at(-1).reframe, true);
  assert.equal(widget.pickFriend('nobody'), null, 'an unknown player is a no-op');
});

test('the daily results open on the standings; the gold button enters the globe view and back returns', () => {
  const init = body(modeSource, 'export function initDrawMode(');
  // The dock's secondary button (no longer gold) opens round 1, You showing.
  assert.match(init, /ui\.sketches\.addEventListener\('click', \(\) => openGlobe\(\{ slot: 0 \}\)\)/);
  assert.match(init, /ui\.globeBack\.addEventListener\('click', showStandings\)/);
  const show = body(modeSource, 'function showResults(');
  assert.match(show, /ui\.globeView\.hidden = true;\s*ui\.head\.hidden = true;\s*ui\.standings\.hidden = false;/);
  assert.match(show, /renderStandings\(\)/);
  // A score tap becomes a pending pick, applied once the round's chips mount.
  assert.match(body(modeSource, 'function openGlobe('), /pendingPick = friendId \? \{ slot: Number\(slot\), friendId \} : null;/);
  assert.match(body(modeSource, 'function mountRoundFriends('), /if \(initialFriendId\) roundFriendsWidget\.pickFriend\?\.\(initialFriendId\);/);
  // A column head opens that round with everyone's drawings (no pending pick).
  assert.match(body(modeSource, 'function mountBoardHead('), /onPick: \(\{ slot \}\) => openGlobe\(\{ slot \}\)/);
  // Back is a step inside the results, never a new screen: it re-shows the
  // standings and lets any in-flight round paint go.
  const back = body(modeSource, 'function showStandings(');
  assert.match(back, /roundFriendsGeneration\+\+;/);
  assert.match(back, /ui\.globeView\.hidden = true;\s*ui\.head\.hidden = true;\s*ui\.standings\.hidden = false;/);
});

test('the daily flow has no All rounds path: the standings replace it; Practice keeps its sheet', () => {
  const standings = pageSource.slice(pageSource.indexOf('<section id="draw-standings"'), pageSource.indexOf('<div id="draw-globe-view"'));
  assert.doesNotMatch(standings, /draw-all-rounds|All rounds/);
  assert.match(standings, /<button id="draw-share" class="primary" type="button" hidden>Share result<\/button>/, 'share is the dock primary on the standings');
  const show = body(modeSource, 'function showResults(');
  assert.match(show, /ui\.allRounds\.hidden = true;/);
  assert.match(show, /\/\/ Practice keeps[\s\S]*ui\.allRounds\.hidden = false;/);
});

test('the standings paint a skeleton while loading, never false zeros, and an error line on failure', () => {
  // K1: the skeleton is the real board rows as ghosts, painted before the
  // friends promise is awaited; a failure is a note beside your own row.
  const standings = body(modeSource, 'function renderStandings(');
  assert.match(standings, /paintGhostBoard\(\)/);
  assert.ok(standings.indexOf('paintGhostBoard()') < standings.indexOf('dayFriendsPromise.then('), 'ghost rows before the await');
  assert.doesNotMatch(standings, /loadingSkeletonHtml/);
  assert.match(body(modeSource, 'function paintBoard('), /Could not load friends\. Close this and open it again to retry\./);
  assert.doesNotMatch(standings, /textContent: '0'|>0</);
});

test('the standings and the globe view read one friend summary: same data, one fetch', () => {
  // The first fetch is the Daily session's memoised loader; only a cached
  // paint asks it to revalidate (refreshFriends), so there is never a second
  // request for a screen that had nothing cached.
  assert.match(body(modeSource, 'function renderStandings('), /const fresh = cached && dailySession\?\.refreshFriends \? dailySession\.refreshFriends\(\) : dailySession\?\.friendDaySummaries\?\.\(\);\s*dayFriendsPromise = Promise\.resolve\(fresh\)/);
  assert.match(body(modeSource, 'function mountRoundFriends('), /dailySession\.friendRoundSummaries\?\.\(slot\)/);
  // Both hooks are the same cached loader in the Daily session: one request.
  assert.match(dailySource, /friendRoundSummaries: async \(\) => loadFriends\(\),\s*friendDaySummaries: async \(\) => loadFriends\(\)/);
  assert.match(dailySource, /const loadFriends = \(\) => friendsPromise \|\|= fetchDailyDrawFriends\(date\);/);
});
