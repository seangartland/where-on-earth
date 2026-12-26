// Sketch results, Mockup B (the Board), and its loading fixes
// (REPORT-SKETCH-POSTGAME-LOADING.md K1 to K11, KS1 to KS3). draw-mode.js
// cannot load under node (it imports three through the browser import map), so
// its wiring is read from source, like sketch-results-screen.test.mjs. The
// board, thumbnails, caches and award store run for real.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';

globalThis.location ??= new URL('https://where-on.earth/');
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const html = read('index.html');
const css = read('src/styles/game.css');
const mode = read('src/modes/draw-mode.js');
const split = read('src/modes/daily-split.js');
const dailyDraw = read('src/modes/daily-draw.js');
const dateline = read('src/game/dateline-view.js');

const friendsApi = await import('../src/modes/daily-draw-friends.js');
const {
  BOARD_CAP, boardWindow, cachedDayFriends, cachedFriendRound, clearFriendRoundCache, drawStandingsRows, ghostBoardRows, loadFriendRound,
  mountDrawBoardHead, mountDrawFriendChips, mountDrawStandings, prefetchFriendRounds, rememberDayFriends,
} = friendsApi;
const { drawingThumbSvg } = await import('../src/game/draw-thumb.js');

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

function fakeDocument() {
  const element = () => ({
    children: [], listeners: {}, attributes: {}, parent: null, innerHTML: '',
    append(...nodes) { for (const node of nodes) { if (typeof node === 'string') continue; node.parent = this; this.children.push(node); } },
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); },
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this); this.parent = null; },
  });
  return { createElement: () => element() };
}
const find = (node, test) => (test(node) ? node : (node.children || []).map((child) => find(child, test)).find(Boolean) || null);
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const TARGETS = ['country:Portugal', 'country:Kenya', 'country:Madagascar', 'country:Peru', 'country:Iceland'];
function person(id, name, rounds, extra = {}) {
  return { friendId: id, displayName: name, seal: { initials: name[0] }, played: true, completedAt: 1, total: rounds.reduce((a, b) => a + b, 0), rounds: rounds.map((total, slot) => ({ slot, targetId: TARGETS[slot], total })), ...extra };
}
const OWN = { displayName: 'You', seal: { initials: 'Y' }, total: 3698, rounds: [892, 640, 880, 528, 758].map((total, slot) => ({ slot, total })) };
const MEG = person('meg', 'Meg', [851, 742, 906, 612, 737]);
const GABE = person('gabe', 'Gabe', [781, 701, 790, 509, 717]);
const THADD = person('thadd', 'Thadd', [661, 503, 716, 389, 629]);

const SHAPE = { id: 'country:Portugal', name: 'Portugal', silhouette: [[-9.5, 37], [-7, 37], [-7, 42], [-9.5, 42], [-9.5, 37]] };

// --- The board grid ----------------------------------------------------------

test('the board is one flat grid row per player: rank, seal disc, name, five plain scores, total', () => {
  const rows = drawStandingsRows({ own: OWN, friends: [MEG, GABE, THADD], targets: TARGETS });
  globalThis.document = fakeDocument();
  const host = document.createElement('ol');
  mountDrawStandings({ host, rows, ownInk: '#F2559C' });
  assert.equal(host.children.length, 4);
  const you = host.children[1];
  assert.equal(you.className, 'draw-standings-row draw-board-row you', 'your row is highlighted');
  assert.deepEqual(you.children.map((node) => node.className.split(' ')[0]), ['ft-rank', 'ft-av', 'draw-board-name', ...Array(5).fill('draw-board-cell'), 'ft-score']);
  assert.equal(you.children[0].textContent, '2');
  assert.equal(you.children[2].textContent, 'You');
  assert.equal(you.children[7].textContent, '758');
  assert.equal(you.children[8].textContent, '3,698');
  // The grid in CSS: rank, disc, name, five rounds, total.
  assert.match(css, /\.draw-board-cols, \.draw-board-row \{ display: grid; grid-template-columns: 16px 22px minmax\(0, 1fr\) repeat\(5, 29px\) 50px;/);
});

test('scores are plain numbers (no boxes) and only the round\'s best is gold and bold', () => {
  const rows = drawStandingsRows({ own: OWN, friends: [MEG, GABE, THADD], targets: TARGETS });
  globalThis.document = fakeDocument();
  const host = document.createElement('ol');
  mountDrawStandings({ host, rows, ownInk: '#F2559C' });
  const cells = (index) => host.children[index].children.filter((node) => node.className.startsWith('draw-board-cell'));
  // Round bests: You 892 (r1), Meg 742 (r2), 906 (r3), 612 (r4), You 758 (r5).
  assert.deepEqual(cells(0).map((cell) => cell.className.includes('is-best')), [false, true, true, true, false], 'Meg');
  assert.deepEqual(cells(1).map((cell) => cell.className.includes('is-best')), [true, false, false, false, true], 'You');
  assert.deepEqual(cells(2).map((cell) => cell.className.includes('is-best')), [false, false, false, false, false], 'Gabe');
  const cell = css.match(/\n\.draw-board-cell \{([^}]*)\}/)[1];
  assert.match(cell, /border: 0/);
  assert.match(cell, /background: none/);
  assert.doesNotMatch(cell, /border-radius|box-shadow/, 'no box');
  assert.match(css, /\.draw-board-cell\.is-best \{ color: var\(--gold\); font-weight: 850; \}/);
  assert.doesNotMatch(css, /\.draw-board-cell\.is-best \{[^}]*(background|box-shadow|border)/, 'the gold is text only');
});

test('your five sketches are the column heads: thumbnails, and a Total label over the totals column', () => {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const picks = [];
  const columns = TARGETS.map((id, slot) => ({ slot, name: id.split(':')[1], svg: drawingThumbSvg(SHAPE, [[-9, 38], [-8, 41], [-7.5, 39]], '#F2559C', 28) }));
  mountDrawBoardHead({ host, columns, onPick: (pick) => picks.push(pick) });
  const heads = host.children.filter((node) => node.className === 'draw-board-head');
  assert.equal(heads.length, 5);
  assert.ok(heads.every((head) => head.innerHTML.startsWith('<svg')), 'each head is a thumbnail');
  assert.equal(host.children.length, 9, 'three pad cells, five heads, one Total label');
  assert.equal(host.children.at(-1).textContent, 'Total');
  assert.equal(host.children.at(-1).className, 'draw-board-total-label');
  assert.match(heads[1].attributes['aria-label'], /^Round 2, Kenya: everyone's sketches$/);
  heads[3].listeners.click();
  assert.deepEqual(picks, [{ slot: 3 }], 'a head opens that round, everyone');
  assert.match(css, /\.draw-board-head \{[^}]*width: 29px; height: 34px/);
});

test('a thumbnail is your drawing in your ink over the faint true outline, in the reference geometry', () => {
  const svg = drawingThumbSvg(SHAPE, [[-9, 38], [-8, 41], [-7.5, 39]], '#F2559C', 28);
  assert.match(svg, /^<svg class="draw-thumb" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">/);
  const [outline, drawing] = svg.match(/<path [^>]*>/g);
  assert.match(outline, /stroke="#b9f7ff" stroke-opacity="\.38" stroke-width="1" stroke-linejoin="round"/);
  assert.match(outline, /Z"/, 'the true outline is closed');
  assert.match(drawing, /stroke="#F2559C" stroke-width="1\.5" stroke-linecap="round"/);
  assert.doesNotMatch(drawing, /Z"/, 'the drawing is an open line');
  // Same transform for both: the outline fills the padded square, 12% each side.
  const xs = [...outline.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(Math.min(...xs.map((p) => p[0])) >= 3.3 && Math.max(...xs.map((p) => p[0])) <= 24.7);
  assert.equal(drawingThumbSvg({ silhouette: [] }, [], '#fff'), '', 'no silhouette, no thumbnail');
  assert.doesNotMatch(drawingThumbSvg(SHAPE, [], '#F2559C'), /stroke="#F2559C"/, 'an empty drawing leaves the outline alone');
});

test('the seal disc keeps each friend\'s colour in the board row (KS3)', () => {
  const rows = drawStandingsRows({ own: OWN, friends: [{ ...MEG, seal: { initials: 'M', disc: 'gold' } }], targets: TARGETS });
  globalThis.document = fakeDocument();
  const host = document.createElement('ol');
  mountDrawStandings({ host, rows, ownInk: '#F2559C' });
  const seals = host.children.map((row) => find(row, (node) => node.className?.includes('draw-standings-seal')));
  assert.match(seals[1].attributes.style, /^--ink:#F2559C;--seal-text:/);
  assert.match(seals[0].attributes.style, /^--ink:#[0-9A-Fa-f]{6};--seal-text:/);
  assert.match(css, /\n\.draw-standings-row \.draw-standings-seal \{[^}]*background: var\(--ink, #f3e7d3\)/);
});

// --- What the board drops ----------------------------------------------------

test('the dropped elements are gone: no win line, margin, WINNER tag, gilded card, header or hint', () => {
  const sheet = html.slice(html.indexOf('<section id="draw-standings"'), html.indexOf('<div id="draw-globe-view"'));
  for (const gone of [/winline/, /draw-standings-winner/, /draw-standings-margin/, /Winner|WINNER/, /is-winner/, /Round · tap any score/, /Highlighted =/, /draw-standings-hint/, /draw-standings-card/, /‹ Back to today/]) {
    assert.doesNotMatch(sheet, gone, String(gone));
  }
  for (const gone of [/wins the day/, /won the day/, /by \$\{/, /Winner/, /is-winner/, /datelineHeader/]) {
    assert.doesNotMatch(mode, gone, String(gone));
  }
  assert.doesNotMatch(read('src/modes/daily-draw-friends.js'), /Winner|is-winner|draw-standings-top|draw-standings-rounds/);
  for (const gone of [/\.draw-standings-card/, /\.draw-standings-winline/, /\.draw-standings-margin/, /\.draw-standings-row\.is-winner/, /\.draw-standings-round\b/, /\.draw-standings-hint/, /\.draw-standings-cols/]) {
    assert.doesNotMatch(css, gone, String(gone));
  }
  // The date separator is " · ", the label is sentence case, nothing is letter-spaced.
  assert.match(mode, /`Sketch · \$\{eyebrowDate\(date\)\}`/);
  const board = css.slice(css.indexOf('Sketch results, Board layout'), css.indexOf('.draw-results-head[hidden]'));
  assert.doesNotMatch(board, /letter-spacing|text-transform/);
  assert.match(sheetTitle(), /Friends/);
  function sheetTitle() { return sheet.match(/friends-today-title">([^<]*)</)[1]; }
});

test('one sheet in the Pin Ledger shell: close, hero, meta, XP slot, Friends, Yesterday line, countdown, dock', () => {
  const sheet = html.slice(html.indexOf('<section id="draw-standings"'), html.indexOf('<div id="draw-globe-view"'));
  const order = ['icon-close', 'draw-standings-back', 'results-hero', 'results-meta', 'id="draw-standings-xp"', 'id="draw-standings-friends"', 'id="draw-standings-cols"', 'id="draw-standings-list"', 'id="draw-standings-caption"', 'id="draw-standings-yesterday"', 'next-game', 'results-dock'].map((needle) => sheet.indexOf(needle));
  assert.ok(order.every((at) => at > -1), 'every piece exists');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in reading order, countdown under the board and above the dock');
  assert.match(sheet, /class="screen results-screen draw-standings-screen"/);
  assert.match(sheet, /<p id="draw-standings-caption" class="draw-board-caption" hidden>Tap a sketch or score to compare · gold is the round's best<\/p>/);
  assert.match(sheet, /<span id="draw-standings-eyebrow">Sketch<\/span><b id="draw-standings-total">0<\/b>/);
  assert.match(sheet, /<span id="draw-standings-streak" class="streak"><\/span><span id="draw-standings-rank" class="result-rank"><\/span>/);
  assert.match(sheet, /<button id="draw-standings-back" class="draw-standings-today" type="button" aria-label="Back to today" hidden>‹ Today<\/button>/);
  // The dock: white primary Share, status inside it (KS2), secondary pill.
  const dock = sheet.slice(sheet.indexOf('results-dock'));
  assert.ok(dock.indexOf('id="draw-share"') < dock.indexOf('id="draw-share-status"') && dock.indexOf('id="draw-share-status"') < dock.indexOf('id="draw-standings-sketches"'));
  assert.match(dock, /<button id="draw-standings-sketches" class="review-pill" type="button">All sketches<\/button>/);
  assert.match(dock, /<p id="draw-share-status" role="status"><\/p>/);
  // The Pin Ledger rules are shared: the same selectors list the Sketch sheet.
  assert.match(css, /#draw-standings \.results-dock, #results-screen \.results-dock \{[^}]*position: sticky; bottom: 0/);
  assert.match(css, /#draw-standings \.xp-award-toggle, #results-screen \.xp-award-toggle \{[^}]*min-height: 40px/);
  assert.match(css, /#draw-standings \.next-game, #results-screen \.next-game \{/);
  assert.match(css, /\.results-yday\[data-state="loading"\] \{ visibility: hidden/, 'the Yesterday slot is reserved while the fetch is out');
});

// --- Board cap ---------------------------------------------------------------

test('past five players the board shows the top three, a gap, then your row with its neighbours, and See all N', () => {
  const rows = Array.from({ length: 9 }, (_, index) => ({ rank: index + 1, name: `P${index + 1}`, you: index === 5, rounds: [1, 2, 3, 4, 5], best: [], total: 100 - index }));
  const shown = boardWindow(rows);
  assert.deepEqual(shown.map((row) => (row.gap ? '…' : row.name)), ['P1', 'P2', 'P3', '…', 'P5', 'P6', 'P7', '…']);
  assert.deepEqual(boardWindow(rows.slice(0, 5)).map((row) => row.name), ['P1', 'P2', 'P3', 'P4', 'P5'], 'five or fewer: everyone');
  assert.equal(BOARD_CAP, 5);
  // You in the top three merge with the window: no gap above you.
  const first = rows.map((row, index) => ({ ...row, you: index === 0 }));
  assert.deepEqual(boardWindow(first).map((row) => (row.gap ? '…' : row.name)), ['P1', 'P2', 'P3', '…']);
  globalThis.document = fakeDocument();
  const host = document.createElement('ol');
  const expands = [];
  const result = mountDrawStandings({ host, rows: drawStandingsRows({ own: OWN, friends: [MEG, GABE, THADD, person('a', 'Ana', [500, 500, 500, 500, 500]), person('b', 'Bo', [400, 400, 400, 400, 400]), person('c', 'Cy', [300, 300, 300, 300, 300])], targets: TARGETS }), onExpand: () => expands.push(1) });
  assert.equal(result.truncated, true);
  const more = host.children.at(-1);
  assert.equal(more.className, 'draw-board-more');
  assert.equal(more.children[0].textContent, 'See all 7 ›');
  more.children[0].listeners.click();
  assert.equal(expands.length, 1);
});

// --- Ghost rows before the await (K1) ----------------------------------------

test('ghost rows are the real row markup, painted before the friends promise is awaited', () => {
  globalThis.document = fakeDocument();
  const [ghost] = ghostBoardRows(3);
  assert.equal(ghostBoardRows(3).length, 3);
  assert.equal(ghost.className, 'draw-standings-row draw-board-row is-ghost');
  assert.deepEqual(ghost.children.map((node) => node.className.split(' ')[0]), ['ft-rank', 'ft-av', 'draw-board-name', ...Array(5).fill('draw-board-cell'), 'ft-score'], 'same grid cells as a real row');
  const standings = body(mode, 'function renderStandings(');
  assert.ok(standings.indexOf('paintGhostBoard()') > -1 && standings.indexOf('paintGhostBoard()') < standings.indexOf('.then('), 'ghosts first');
  assert.ok(standings.indexOf('paintBoard(cached)') < standings.indexOf('refreshFriends') || standings.indexOf('paintBoard(cached)') < standings.indexOf('friendDaySummaries'), 'a cached payload paints before any fetch');
  assert.match(body(mode, 'function paintGhostBoard('), /ghostBoardRows\(Math\.min\(count \+ 1, BOARD_CAP\)\)/, 'sized from a remembered, capped count');
  assert.match(mode, /const FRIEND_COUNT_KEY = 'woe-sketch-friend-count'/);
  assert.match(mode, /Math\.min\(8, /);
  assert.match(body(mode, 'function paintBoard('), /ui\.standingsCaption\.hidden = !others/, 'the caption waits for real rows');
  assert.match(body(mode, 'function paintGhostBoard('), /ui\.standingsCaption\.hidden = true/);
  assert.match(css, /\.draw-board-row\.is-ghost \.ft-av/);
  assert.match(css, /\.draw-board-row \{ min-height: 38px;/, 'ghost and real rows share one height');
});

// --- KS1: states -------------------------------------------------------------

test('no friends or signed out: your row stays above Pin\'s notes, never a one-row victory (KS1)', () => {
  const paint = body(mode, 'function paintBoard(');
  assert.match(paint, /Friends can't see this score until you sign in: queued scores send automatically once you do\./);
  assert.match(paint, /No friends have finished Sketch yet\./);
  assert.match(paint, /Invite friends/);
  assert.match(paint, /ui\.standingsRank\.textContent = others > 0 \? rankText\(you\?\.rank, rows\.length\) : ''/, 'no "1st of 1"');
  const rows = drawStandingsRows({ own: OWN, friends: [], targets: TARGETS });
  assert.equal(rows.length, 1);
  assert.ok(rows[0].you);
});

// --- Sketch award persistence (K4) -------------------------------------------

test('the Sketch award persists per date and a later page session reads it back', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) };
  const first = await import('../src/modes/sketch-awards.js?session-one');
  const award = { total: 81, base: 50, score: 31, postcards: 0, bullseyes: 0, levelBefore: 26, levelAfter: 26 };
  first.recordSketchProgressionAward('2026-12-25', award);
  assert.deepEqual(first.sketchProgressionAwardFor('2026-12-25'), award);
  assert.deepEqual(JSON.parse(store.get('woe-sketch-award-v1')), { date: '2026-12-25', award });
  // A reload: a fresh module (empty Map) falls back to the stored award for that date only.
  const second = await import('../src/modes/sketch-awards.js?session-two');
  assert.deepEqual(second.sketchProgressionAwardFor('2026-12-25'), award);
  assert.equal(second.sketchProgressionAwardFor('2026-12-24'), null, 'another date never reads it');
  store.set('woe-sketch-award-v1', '{not json');
  assert.equal((await import('../src/modes/sketch-awards.js?session-three')).sketchProgressionAwardFor('2026-12-25'), null, 'a corrupt entry is a miss');
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const fourth = await import('../src/modes/sketch-awards.js?session-four');
  fourth.recordSketchProgressionAward('2026-12-26', award);
  assert.deepEqual(fourth.sketchProgressionAwardFor('2026-12-26'), award, 'storage denied: the in-memory award still works');
  delete globalThis.localStorage;
});

test('the XP slot is Pin\'s toggle from the first paint, with the Sketch award', () => {
  const slot = read('src/account/xp-slot.js');
  assert.match(slot, /class="xp-award-toggle\$\{profile \? '' : ' is-ghost'\}" data-award="\$\{award \? 1 : 0\}"/);
  assert.match(slot, /Level \$\{profile\.level\} · \$\{profile\.xpToNext\} to Level \$\{profile\.level \+ 1\}/);
  const sync = body(mode, 'function syncStandingsXp(');
  assert.ok(sync.indexOf('paintXpSlot(line, cachedOwnProfile(), sketchProgressionAwardFor(date), ui.standingsCard)') < sync.indexOf('progression()'), 'painted from cache before the refresh');
  assert.match(html, /<div id="draw-standings-xp" class="traveler-xp xp-award" hidden aria-live="polite"><\/div>/);
  assert.match(css, /#draw-standings \.xp-award-toggle, #results-screen \.xp-award-toggle \{[^}]*min-height: 40px/, 'reserved at 40 px');
});

// --- Level-up (K8), Share (KS2) ----------------------------------------------

test('the level-up waits for the sheet to settle, and share feedback lands in the Sketch dock', () => {
  assert.match(mode, /const SETTLE_MS = 600/);
  assert.match(body(mode, 'function queueSketchLevelUp('), /setTimeout\(open, Math\.max\(0, settledAt - performance\.now\(\)\)\)/);
  assert.match(body(mode, 'function showResults('), /settledAt = performance\.now\(\) \+ SETTLE_MS/);
  assert.match(body(mode, 'function syncStandingsXp('), /queueSketchLevelUp\(epoch, award, profile, toggle\)/);
  assert.doesNotMatch(mode, /showLevelUp\([^)]*\);\s*\n\s*\}\);\s*\n\s*window/);
  const init = body(mode, 'export function initDrawMode(');
  assert.match(init, /shareResult\(dailySession\.shareText\(results\), ui\.share, ui\.shareStatus\)/);
  assert.match(mode, /shareStatus: document\.getElementById\('draw-share-status'\)/);
});

// --- Caches (K2, K3, K10, K11) -----------------------------------------------

test('the day friends payload is cached per date: memory first, then sessionStorage', () => {
  const store = new Map();
  globalThis.sessionStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) };
  assert.equal(cachedDayFriends('2026-12-25'), null);
  rememberDayFriends('2026-12-25', [MEG]);
  assert.deepEqual(cachedDayFriends('2026-12-25'), [MEG]);
  assert.ok(store.has('woe-sketch-friends-v1:2026-12-25'));
  // A reload keeps sessionStorage: another date's entry is read from it.
  store.set('woe-sketch-friends-v1:2026-12-24', JSON.stringify([GABE]));
  assert.deepEqual(cachedDayFriends('2026-12-24'), [GABE]);
  store.set('woe-sketch-friends-v1:2026-12-23', 'garbage');
  assert.equal(cachedDayFriends('2026-12-23'), null);
  delete globalThis.sessionStorage;
  // The sheet paints from it synchronously and the fetch revalidates.
  assert.match(body(mode, 'function renderStandings('), /const cached = cachedDayFriends\(date\);\s*if \(cached\) paintBoard\(cached\);/);
  assert.match(body(mode, 'function renderStandings('), /rememberDayFriends\(date, friends \|\| \[\]\)/);
  assert.match(dailyDraw, /const refreshFriends = \(\) => \{ friendsPromise = null; return loadFriends\(\); \};/);
});

test('friend rounds are cached by date, friend and slot across mounts; a pick reads the cache first', async () => {
  const cache = { done: new Map(), pending: new Map() };
  const calls = [];
  const fetchRound = async (date, friendId, slot, targetId) => { calls.push(`${friendId}:${slot}`); return { targetId, round: { slot, points: [[1, 2], [3, 4]], total: 800 } }; };
  const mount = (onAll) => {
    globalThis.document = fakeDocument();
    return mountDrawFriendChips({
      host: document.createElement('div'), sheetHost: document.createElement('div'), date: '2026-12-25', slot: 1, targetId: TARGETS[1],
      ownRound: { total: 640, points: [[0, 0]] }, friends: [MEG, GABE], ranked: true, ownInk: '#F2559C',
      renderDrawing() {}, renderScores() {}, renderAll: onAll, fetchRound, roundCache: cache,
    });
  };
  const first = mount(() => {});
  await settle();
  assert.deepEqual(calls.sort(), ['gabe:1', 'meg:1']);
  first.destroy();
  mount(() => {}).destroy();
  await settle();
  assert.equal(calls.length, 2, 'a second mount refetches nothing');
  // A numeral pick while a load is in flight shares the one request (the duplicate is gone).
  calls.length = 0;
  const other = { done: new Map(), pending: new Map() };
  const slow = async (...args) => { calls.push(args[1]); await settle(5); return { targetId: args[3], round: { points: [[1, 1]], total: 1 } }; };
  globalThis.document = fakeDocument();
  const widget = mountDrawFriendChips({ host: document.createElement('div'), date: '2026-12-26', slot: 0, targetId: TARGETS[0], ownRound: { total: 1, points: [] }, friends: [MEG], ranked: true, renderDrawing() {}, renderScores() {}, renderAll() {}, fetchRound: slow, roundCache: other });
  await widget.pickFriend('meg');
  assert.deepEqual(calls, ['meg'], 'pick and loadAll made one request');
  widget.destroy();
});

test('the default fetcher uses the module-level cache; prefetch fills all five slots', async () => {
  clearFriendRoundCache();
  const calls = [];
  const fetchRound = async (date, friendId, slot, targetId) => { calls.push(`${friendId}:${slot}`); return { targetId, round: { slot, points: [[1, 1]], total: 1 } }; };
  await prefetchFriendRounds({ date: '2026-12-25', friends: [MEG, GABE, { ...THADD, played: false }], targets: TARGETS, fetchRound });
  assert.equal(calls.length, 10, 'two friends who played, five slots each; the one mid-game is skipped');
  assert.ok(cachedFriendRound('2026-12-25', 'meg', 4));
  assert.equal(cachedFriendRound('2026-12-25', 'thadd', 0), null);
  // Revisit: served from the cache, no request. A repeated prefetch starts none.
  const hit = await loadFriendRound('2026-12-25', 'gabe', 2, TARGETS[2], async () => { throw new Error('should not fetch'); });
  assert.equal(hit.targetId, TARGETS[2]);
  await prefetchFriendRounds({ date: '2026-12-25', friends: [MEG, GABE], targets: TARGETS, fetchRound });
  assert.equal(calls.length, 10);
  // Failures are not cached.
  await assert.rejects(loadFriendRound('2026-12-25', 'zed', 0, TARGETS[0], async () => { throw new Error('boom'); }));
  assert.equal(cachedFriendRound('2026-12-25', 'zed', 0), null);
  clearFriendRoundCache();
  assert.match(body(mode, 'function paintBoard('), /prefetchFriendRounds\(\{ date, friends, targets: targetIds \}\)/, 'started when the standings paint');
});

test('the camera frames once: it waits at most 400 ms, and later drawings join without a reframe', async () => {
  assert.equal(friendsApi.FRAME_WAIT_MS, 400);
  const painted = [];
  const fetchRound = async (date, friendId, slot, targetId) => {
    if (friendId === 'gabe') await settle(60);
    return { targetId, round: { points: [[1, 1], [2, 2]], total: 700 } };
  };
  globalThis.document = fakeDocument();
  const widget = mountDrawFriendChips({
    host: document.createElement('div'), date: '2026-12-25', slot: 0, targetId: TARGETS[0], ownRound: { total: 1, points: [[0, 0]] },
    friends: [MEG, GABE], ranked: true, ownInk: '#F2559C', renderDrawing() {}, renderScores() {},
    renderAll: (people, selected, reframe) => painted.push({ n: people.length, reframe }), fetchRound, frameWaitMs: 20,
  });
  await settle(120);
  // Meg arrived inside the wait: framed once with her. Gabe came later: repaint only.
  assert.deepEqual(painted, [{ n: 2, reframe: true }, { n: 3, reframe: false }]);
  widget.destroy();
  // All present inside the wait: one paint, one frame.
  painted.length = 0;
  globalThis.document = fakeDocument();
  const quick = mountDrawFriendChips({
    host: document.createElement('div'), date: '2026-12-25', slot: 0, targetId: TARGETS[0], ownRound: { total: 1, points: [[0, 0]] },
    friends: [MEG, THADD], ranked: true, renderDrawing() {}, renderScores() {},
    renderAll: (people, selected, reframe) => painted.push({ n: people.length, reframe }), fetchRound: async (d, f, s, targetId) => ({ targetId, round: { points: [[1, 1]], total: 1 } }),
  });
  await settle(30);
  assert.deepEqual(painted, [{ n: 3, reframe: true }]);
  quick.destroy();
  // A repaint (top-friends order landed) never moves the camera.
  const again = [];
  globalThis.document = fakeDocument();
  const w = mountDrawFriendChips({ host: document.createElement('div'), date: '2026-12-27', slot: 0, targetId: TARGETS[0], ownRound: { total: 1, points: [[0, 0]] }, friends: [MEG], ranked: true, renderDrawing() {}, renderScores() {}, renderAll: (p, s, reframe) => again.push(reframe), fetchRound: async (d, f, s, targetId) => ({ targetId, round: { points: [[1, 1]], total: 1 } }) });
  await settle(10);
  w.repaint();
  assert.deepEqual(again, [true, false]);
  w.destroy();
});

test('chips mount from the round summaries alone; /v1/friends only reorders the layers (K9)', () => {
  const mount = body(mode, 'function mountRoundFriends(');
  assert.doesNotMatch(mount, /Promise\.all\(\[/);
  assert.match(mount, /const topFriends = Promise\.resolve\(loadTopFriends\(\)\)\.catch\(\(\) => null\);/);
  assert.ok(mount.indexOf('mountDrawFriendChips(') < mount.indexOf('topFriends.then') || mount.indexOf('Promise.resolve(topFriends)') > mount.indexOf('mountDrawFriendChips('), 'the strip mounts first');
  assert.match(mount, /Promise\.resolve\(topFriends\)\.then\(\(\) => \{ if \(widget === roundFriendsWidget\) widget\.repaint\?\.\(\); \}\)/);
});

// --- Yesterday (K3, K6, K7) --------------------------------------------------

test('loadYesterdayLine takes the game: Sketch asks for sketch, Pin keeps pin', () => {
  assert.match(dateline, /export async function loadYesterdayLine\(host, todayKey, onOpen = null, \{ keepOnMiss = false, game = 'pin' \} = \{\}\)/);
  assert.match(dateline, /await fetchDayResults\(game, dateKey\)/);
  assert.doesNotMatch(dateline, /fetchDayResults\('pin', dateKey\)/);
  assert.match(read('src/modes/daily-game.js'), /loadYesterdayLine\(host, state\.daily\.date, openYesterdayReview, \{ keepOnMiss: true \}\)/, 'Pin\'s call is unchanged');
  assert.match(mode, /loadYesterdayLine\(host, date, openYesterdaySketch, \{ keepOnMiss: true, game: 'sketch' \}\)/);
});

test('Yesterday starts in parallel with the friends fetch and fills a reserved 44 px slot', () => {
  const show = body(mode, 'function showResults(');
  const at = (needle) => show.indexOf(needle);
  assert.ok(at('renderStandings()') > -1 && at('syncYesterdayLine(epoch)') > at('renderStandings()'));
  assert.doesNotMatch(body(mode, 'function renderStandings('), /syncYesterdayLine|loadYesterday/, 'not inside the friends .then');
  assert.match(css, /\.results-yday \{[^}]*min-height: 44px/);
  assert.match(body(mode, 'function syncYesterdayLine('), /host\.dataset\.state = 'loading'/);
  // Prefetch yesterday's session and friends when the line paints.
  assert.match(body(mode, 'function syncYesterdayLine('), /yesterdayPrefetchImpl\?\.\(yesterdayKey\(date\)\)/);
  assert.match(split, /prefetchPastSketch\)/);
  assert.match(dailyDraw, /export function prefetchPastSketch\(date\)/);
  assert.match(dailyDraw, /const stored = \(warm && await warm\.session\.catch\(\(\) => null\)\) \|\| await fetchPastDrawSession\(date\)/);
});

test('"‹ Today" restores today\'s sheet from memory and sits in the fixed header row (K6, K7)', () => {
  const open = body(mode, 'async function openYesterdaySketch(');
  assert.match(open, /\{ dailySession, session, results, round \}/, 'today is held before yesterday opens');
  const leave = body(mode, 'function leaveYesterday(');
  assert.match(leave, /dailySession = held\.dailySession; session = held\.session; results = held\.results; round = held\.round;\s*showResults\(\);/);
  assert.match(leave, /dailySession\?\.onLeave\?\.\(\)/, 'with nothing held, the review\'s own back runs');
  assert.match(mode, /ui\.standingsBack\.addEventListener\('click', leaveYesterday\)/);
  // Reserved: absolutely positioned beside the close, so showing it moves nothing.
  assert.match(css, /\.draw-standings-today \{ position: absolute; top: 5px; left: 5px;/);
  const sheet = html.slice(html.indexOf('<section id="draw-standings"'), html.indexOf('<div id="draw-globe-view"'));
  assert.ok(sheet.indexOf('draw-standings-back') < sheet.indexOf('results-hero'));
  // Content is never cleared before the new data is ready: the swap is one synchronous showResults.
  assert.doesNotMatch(body(mode, 'function paintStandingsSheet('), /replaceChildren\(\)|innerHTML = ''/);
});

// --- Structure ---------------------------------------------------------------

test('no em dashes in what this build added or changed', () => {
  for (const path of ['src/modes/draw-mode.js', 'src/modes/daily-draw-friends.js', 'src/modes/sketch-awards.js', 'src/modes/daily-draw.js', 'src/modes/daily-split.js', 'src/account/xp-slot.js', 'src/game/draw-thumb.js', 'src/game/dateline-view.js', 'test/sketch-board.test.mjs']) {
    assert.doesNotMatch(read(path), /\u2014/, `${path} has an em dash`);
  }
  const sheet = html.slice(html.indexOf('<section id="draw-standings"'), html.indexOf('<div id="draw-globe-view"'));
  assert.doesNotMatch(sheet, /\u2014/);
  assert.doesNotMatch(css.slice(css.indexOf('Sketch results, Board layout')), /\u2014/);
});

test('no import cycles in src, counting dynamic import edges (the deploy versioner rejects any)', () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = `${dir}/${name}`;
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(m?js)$/.test(name)) files.push(full);
    }
  };
  const root = new URL('../src', import.meta.url).pathname;
  walk(root);
  const graph = new Map();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const edges = new Set();
    for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"?]+)['"]/g)) {
      const target = new URL(match[1], `file://${file}`).pathname;
      if (files.includes(target)) edges.add(target);
    }
    graph.set(file, [...edges]);
  }
  const state = new Map();
  const stack = [];
  const cycles = [];
  const visit = (node) => {
    state.set(node, 1); stack.push(node);
    for (const next of graph.get(node) || []) {
      if (state.get(next) === 1) cycles.push([...stack.slice(stack.indexOf(next)), next].map((f) => f.slice(root.length)).join(' > '));
      else if (!state.has(next)) visit(next);
    }
    stack.pop(); state.set(node, 2);
  };
  for (const file of files) if (!state.has(file)) visit(file);
  assert.deepEqual(cycles, []);
  assert.ok(graph.get(`${root}/modes/draw-mode.js`).includes(`${root}/account/xp-slot.js`), 'the graph sees the new edges');
});

// --- Thumbnail union fit and one-line dock (2026-12-26) ---------------------

const thumbPaths = (svg) => svg.match(/<path [^>]*>/g).map((tag) => [...tag.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]));
const insidePad = (paths, size = 28) => paths.flat().every(([x, y]) => [x, y].every((v) => v >= size * 0.12 - 0.06 && v <= size * 0.88 + 0.06));

test('a drawing displaced well off the outline stays fully inside the padded thumbnail with the outline', () => {
  const [outline, drawing] = thumbPaths(drawingThumbSvg(SHAPE, [[10, 50], [14, 53], [12, 48]], '#F2559C', 28));
  assert.equal(drawing.length, 3);
  assert.ok(insidePad([outline, drawing]), 'every coordinate of both paths is inside the 12% padded box');
  const xs = outline.map((p) => p[0]);
  assert.ok(drawing[0][0] > Math.max(...xs), 'the offset stays honest: the drawing is not recentred onto the outline');
});

test('an oversized drawing sets the shared scale and the outline shrinks to fit beside it', () => {
  const [outline, drawing] = thumbPaths(drawingThumbSvg(SHAPE, [[-60, -20], [40, 60], [-60, 60], [40, -20]], '#F2559C', 28));
  assert.ok(insidePad([outline, drawing]));
  const width = (path) => Math.max(...path.map((p) => p[0])) - Math.min(...path.map((p) => p[0]));
  assert.ok(width(outline) < width(drawing) / 4, 'the outline is small next to the oversized drawing');
});

test('both dock labels are the concise strings and the dock rule is one nowrap row', () => {
  assert.match(html, /id="draw-standings-sketches"[^>]*>All sketches</);
  assert.match(html, /id="results-review"[^>]*>Review rounds</);
  assert.match(html, /id="draw-share"[^>]*>Share result</);
  assert.match(html, /id="share-button"[^>]*>Share result</);
  const dockRule = css.match(/#draw-standings \.results-dock, #results-screen \.results-dock \{[^}]*\}/)[0];
  assert.match(dockRule, /display: flex; flex-direction: row; align-items: center/);
  assert.match(css, /\.results-dock \.primary \{[^}]*flex: 1\.2 1 0[^}]*white-space: nowrap/);
  assert.match(css, /\.results-dock \.review-pill \{[^}]*flex: 1 1 0[^}]*white-space: nowrap/);
});
