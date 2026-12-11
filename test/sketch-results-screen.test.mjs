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
const { chipStripLayout, createDrawInkAssigner, mountDrawFriendChips, rankedRoundChips, RESULT_CHIPS_INLINE } = await import('../src/modes/daily-draw-friends.js');
const { displayRoundComponents } = await import('../src/game/draw-scoring.js');
const { DRAW_INKS } = await import('../src/game/draw-ink.js');

const modeSource = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const PALETTE = DRAW_INKS.map(([, , color]) => color);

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

function mountResults({ friends, ownTotal = 812, targetId = 'country:Italy', slot = 0, fetchRound, onDraw = () => {}, onScores = () => {} }) {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const sheetHost = document.createElement('div');
  const widget = mountDrawFriendChips({
    host, sheetHost, date: '2026-12-08', slot, targetId, targetName: 'Italy',
    ownRound: { total: ownTotal, location: 962, shape: 724, size: 768, points: [[12, 42]] },
    friends, ranked: true, ownInk: '#FF4D8D', inkFor: createDrawInkAssigner('#FF4D8D', PALETTE),
    renderDrawing: (points, round, ink) => onDraw({ points, ink }),
    renderScores: (round, who) => onScores({ total: round.total, who }),
    fetchRound,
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
  const title = find(widget.element, (node) => node.className === 'draw-friends-title');
  assert.equal(title.textContent, 'Friends this round · tap to compare');
  // You is selected by default and wears the player's own ink.
  const you = chipsOf(widget.element)[1];
  assert.match(you.className, /is-selected/);
  assert.equal(you.attributes.style, '--ink:#FF4D8D');
});

test('the live reveal strip is unchanged: own chip first, no inks, no more chip', () => {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const widget = mountDrawFriendChips({
    host, date: '2026-12-08', slot: 0, targetId: 'country:Italy', ownRound: { total: 500, points: [] },
    friends: Array.from({ length: 9 }, (_, index) => friend(`f${index}`, `F${index}`, 900 - index)),
  });
  const chips = chipsOf(widget.element);
  assert.equal(chips.length, 10);
  assert.equal(label(chips[0]), 'You 500');
  assert.ok(chips.every((chip) => !chip.attributes.style && !chip.className.includes('draw-friend-more')));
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
  const fayInk = fay.attributes.style.replace('--ink:', '');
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

// --- Inks -------------------------------------------------------------------

test('each friend gets a stable ink from the palette, never the player ink', () => {
  const inkFor = createDrawInkAssigner('#ff4d8d', PALETTE);
  const first = inkFor('ana');
  assert.equal(inkFor('ana'), first, 'stable within the session');
  const many = Array.from({ length: 6 }, (_, index) => inkFor(`f${index}`));
  assert.ok(![first, ...many].includes('#FF4D8D'), 'own ink is reserved for the player');
  assert.equal(new Set([first, ...many.slice(0, 5)]).size, 6, 'six friends, six distinct inks');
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
  assert.equal(drawn.at(-1).ink, ana.attributes.style.replace('--ink:', ''));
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
  for (const name of ['function showResultRound(', 'function renderResultPills(', 'function renderResultCard(', 'function mountRoundFriends(', 'function renderRoundDrawing(', 'function renderTotalsSummary(', 'function isShowingRound(']) {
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
  assert.match(show, /inkFor = createDrawInkAssigner\(drawInkColor\(\), DRAW_INKS\.map/);
  const round = body(modeSource, 'function showResultRound(');
  assert.match(round, /host\.clearReveal\(\);/);
  assert.match(round, /renderResultCard\(entry, entry\.score\);/);
  assert.match(round, /renderRoundDrawing\(entry\.target, entry\.points, drawInkColor\(\)\);/);
  assert.match(round, /mountRoundFriends\(entry, true\);/);
  assert.match(body(modeSource, 'function renderResultCard('), /renderRoundScores\(score, \{ components: ui\.resultComponents, score: ui\.resultWhoScore \}\)/);
  // One chip mount for the live reveal and the results card, never a fork.
  assert.equal(modeSource.match(/mountDrawFriendChips\(/g).length, 1);
  assert.match(body(modeSource, 'function mountRoundFriends('), /const slot = Number\(entry\.slot\);/);
  // The live reveal mounts chips through finishDrawReveal, the one finish
  // both the normal and antipodal reveal paths share.
  assert.match(body(modeSource, 'function finishDrawReveal('), /mountRoundFriends\(entry\)/);
  assert.equal(body(modeSource, 'function reveal(').match(/finishDrawReveal\(target, stroke, score\)/g).length, 2);
});

test('the separate round viewer is retired: no list-to-viewer screen, no Back to results', () => {
  assert.doesNotMatch(modeSource, /openRoundViewer|closeRoundViewer|viewingSlot|Back to results|draw-result-round"/);
  assert.doesNotMatch(interactionSource, /beginDrawReview/);
  assert.doesNotMatch(pageSource, /draw-result-round"|<div class="results-card glass"><button class="icon-close home-nav finished-home-nav" type="button">×<\/button><p id="draw-result-label"/);
  assert.match(body(modeSource, 'export function initDrawMode('), /ui\.next\.addEventListener\('click', nextRound\);/);
});

test('the results screen markup follows the mockup: header with X, round pills, one card, All rounds sheet', () => {
  const screen = pageSource.slice(pageSource.indexOf('<section id="draw-results"'), pageSource.indexOf('</section>\n  </div>\n  </section>', pageSource.indexOf('<section id="draw-results"')));
  assert.match(screen, /<header class="draw-results-head glass"><p id="draw-result-label" class="eyebrow">/);
  assert.match(screen, /<span>\/ 5,000<\/span>/);
  assert.match(screen, /<button class="icon-close home-nav finished-home-nav" type="button">×<\/button><\/header>/);
  assert.match(screen, /<nav id="draw-result-rounds" class="draw-result-rounds" aria-label="Rounds"><\/nav>/);
  assert.match(screen, /<button id="draw-share" class="primary" type="button" hidden>Share result<\/button>/);
  assert.match(screen, /<button id="draw-all-rounds" class="review-pill" type="button">All rounds<\/button>/);
  assert.match(screen, /<button class="icon-close draw-sheet-close" type="button" aria-label="Close all rounds" data-sheet-close>×<\/button>/);
  assert.match(screen, /<div id="draw-result-friends"><\/div>\s*<ol id="draw-result-list"/);
  assert.match(body(modeSource, 'function showResults('), /`Daily Draw · \$\{formatShortDailyDate\(dailySession\.date\)\}`/);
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

test('a stored round reads Shape as similarity and fabricates no distance or size fact', () => {
  const card = { components: { innerHTML: '' }, score: { textContent: '' } };
  const render = loadRenderRoundScores()(displayRoundComponents, {});
  render({ location: 962, shape: 724, size: 768, total: 812 }, card);
  assert.match(card.components.innerHTML, /<span>Shape<\/span><strong>724<\/strong><small>72% similarity<\/small>/);
  assert.match(card.components.innerHTML, /<span>Location<\/span><strong>962<\/strong><small><\/small>/);
  assert.match(card.components.innerHTML, /<span>Size<\/span><strong>768<\/strong><small><\/small>/);
  assert.doesNotMatch(card.components.innerHTML, /km|larger|smaller/);
  assert.equal(card.score.textContent, 812);
  // A legacy pre-scaled local copy is unscaled first: 290 of 350 is Shape 829.
  render({ location: 380, shape: 290, size: 190, total: 860 }, card);
  assert.match(card.components.innerHTML, /<strong>829<\/strong><small>83% similarity<\/small>/);
});
