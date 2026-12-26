// BRIEF-ALL-SKETCHES-2.md: every drawing on the results globe at once, tap
// to highlight; one identity colour (the seal disc); results declutter.
// draw-mode.js and draw-interaction.js import three through the browser
// import map, so their wiring is read from source; everything pure runs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BRIGHT_SEAL_DISCS, CONTRAST_CROSSOVER, SEAL_DISC_COLORS, contrastRatio, contrastTextColor, relativeLuminance, stableSealDisc } from '../src/account/seal-palette.js';
import { facingPathData } from '../src/game/draw-projection.js';
import { solveDrawingsRevealPlan } from '../src/game/draw-reveal-framing.js';
import { angularDistance, lonLatToGlobeVector, lonLatToVector } from '../src/game/draw-geometry.js';
import { identitySeal, migrateSealIdentity, SEAL_DISCS as WORKER_DISCS, validateSeal } from '../account-worker/src/progression.js';

globalThis.location ??= new URL('https://where-on.earth/');
const { mountDrawFriendChips, roundDrawingLayers } = await import('../src/modes/daily-draw-friends.js');

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = source('../index.html');
const mode = source('../src/modes/draw-mode.js');
const interaction = source('../src/game/draw-interaction.js');

function body(text, signature) {
  const start = text.indexOf(signature);
  assert.ok(start >= 0, `${signature} not found`);
  let depth = 0;
  for (let index = text.indexOf(') {', start) + 2; index < text.length; index++) {
    if (text[index] === '{') depth++;
    if (text[index] === '}' && --depth === 0) return text.slice(start, index + 1);
  }
  throw new Error(`${signature} is unterminated`);
}

// --- 1. Element ids ---------------------------------------------------------

test('every getElementById id read by draw-mode and draw-interaction exists in index.html', () => {
  for (const file of [mode, interaction]) {
    const ids = [...file.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((match) => match[1]);
    assert.ok(ids.length > 10);
    for (const id of ids) assert.match(page, new RegExp(`id="${id}"`), id);
  }
  assert.match(mode, /document\.querySelector\('\.draw-result-card'\)/);
  assert.match(page, /<section class="draw-result-card glass"/);
  // XP stays visible, beside the streak in the one-line header.
  assert.match(page, /<div class="draw-results-meta"><p id="draw-result-best" class="streak"><\/p><p id="draw-result-xp" class="traveler-xp" hidden><\/p><\/div>/);
});

// --- 2. Far-side culling ----------------------------------------------------

const pt = (x, facing = true) => ({ x, y: x, facing });
const identity = (point) => point;

test('a fully facing closed ring keeps its closing edge', () => {
  assert.equal(facingPathData([pt(1), pt(2), pt(3)], identity, true), 'M1,1 L2,2 L3,3 Z');
  assert.equal(facingPathData([pt(1), pt(2), pt(3)], identity, false), 'M1,1 L2,2 L3,3');
});

test('points behind the globe split the path and never bridge the limb', () => {
  assert.equal(facingPathData([pt(1), pt(2), pt(3, false), pt(4), pt(5)], identity, false), 'M1,1 L2,2 M4,4 L5,5');
});

test('a closed ring cut at the limb joins the run that wraps past its start', () => {
  // Visible 4,5 then 1,2 is one stretch of the ring: one run, not two.
  assert.equal(facingPathData([pt(1), pt(2), pt(3, false), pt(4), pt(5)], identity, true), 'M4,4 L5,5 L1,1 L2,2');
});

test('a drawing entirely on the far side paints nothing', () => {
  assert.equal(facingPathData([pt(1, false), pt(2, false), pt(3, false)], identity, true), '');
  assert.equal(facingPathData([], identity, true), '');
});

test('every globe line uses the one culled projection; results layers are built once per paint', () => {
  assert.match(interaction, /import \{ facingPathData \} from '\.\/draw-projection\.js';/);
  // The single stored path, the live completed stroke, and each layer.
  assert.match(body(interaction, 'function renderProjected('), /renderPath\(points\.map\(\(point\) => \[point\.x, point\.y\]\), close, points\.map\(\(point\) => point\.facing\)\)/);
  const refresh = body(interaction, 'export function refreshDrawPreview(');
  assert.match(refresh, /renderProjected\(storedVectors, storedVectors\.length > 2\)/);
  assert.match(refresh, /renderProjected\(completed\.vectors, true\)/);
  const layers = body(interaction, 'function refreshStoredDrawings(');
  assert.match(layers, /facingPathData\(layer\.vectors, projected, true\)/);
  assert.match(layers, /layer\.tag\.style\.display = anchor\.facing \? '' : 'none'/);
  assert.doesNotMatch(layers, /createElement/, 'per-frame refresh only moves nodes');
  assert.match(body(interaction, 'export function renderStoredDrawPaths('), /disposeStoredDrawings\(\);/);
  assert.match(body(interaction, 'export function endDrawInteraction('), /disposeStoredDrawings\(\)/);
  assert.match(body(interaction, 'function clear('), /disposeStoredDrawings\(\)/);
});

// --- 3. N-cap framing -------------------------------------------------------

const target = { silhouette: [[0, 0], [2, 0], [2, 2], [0, 2]] };
const ring = (lng, lat) => [[lng, lat], [lng + 1, lat], [lng + 1, lat + 1], [lng, lat + 1]].map(lonLatToGlobeVector);

test('N-cap: truth plus every drawing when one hemisphere holds them', () => {
  const plan = solveDrawingsRevealPlan(target, [ring(5, 0), ring(-20, 10), ring(30, -15)]);
  assert.equal(plan.kind, 'fit-all');
  assert.deepEqual(plan.framed, [0, 1, 2]);
  for (const cap of [plan.targetCap, ...plan.drawingCaps]) {
    assert.ok(angularDistance(plan.cap.center, cap.center) * 180 / Math.PI + cap.radiusDeg <= plan.cap.radiusDeg + 1e-6, 'every cap inside the frame');
  }
  assert.ok(plan.cap.radiusDeg <= 84);
});

test('N-cap: when all cannot fit, the frame is centred on truth and holds only what fits around it', () => {
  const plan = solveDrawingsRevealPlan(target, [ring(20, 0), ring(178, 0)]);
  assert.equal(plan.kind, 'truth-centered');
  assert.deepEqual(plan.cap.center, plan.targetCap.center, 'centred on truth, not the combined cap');
  assert.deepEqual(plan.framed, [0], 'the near drawing fits, the antipodal one waits for its chip');
  const near = plan.drawingCaps[0];
  assert.ok(angularDistance(plan.cap.center, near.center) * 180 / Math.PI + near.radiusDeg <= plan.cap.radiusDeg + 1e-6);
  assert.ok(plan.cap.radiusDeg <= 84);
});

test('N-cap: truth alone when nothing fits beside it', () => {
  const plan = solveDrawingsRevealPlan(target, [ring(178, 0), ring(-179, 3)]);
  assert.equal(plan.kind, 'truth-centered');
  assert.deepEqual(plan.framed, []);
  assert.equal(plan.cap.radiusDeg, plan.targetCap.radiusDeg + 4);
});

test('one camera owner per results transition', () => {
  const all = body(mode, 'function renderAllRoundDrawings(');
  // A friend selected, or your drawing alone: the antipodal sequence.
  assert.match(all, /if \(selected && \(selectedFriendId \|\| layers\.length === 1\)\) \{\s*frameDrawingReveal\(entry\.target, selected\.vectors, undefined, strip\);\s*return;/);
  // The all-view cancels any running sequence before its single frame.
  assert.match(all, /cancelDrawRevealSequence\(\);\s*const plan = solveDrawingsRevealPlan\(/);
  assert.match(all, /host\.frameRevealCap\(assetCapToGlobeCap\(plan\.cap\), strip\);/);
  // Results chrome while results are up; the reveal keeps its own strip.
  assert.match(all, /const strip = ui\.results\.hidden \? undefined : resultsStrip\(\);/);
  assert.match(body(mode, 'function resultsStrip('), /host\.safeStrip\(ui\.resultRounds, ui\.resultCard\)/);
  assert.match(body(mode, 'function frameDrawingReveal('), /frameCap: \(cap, arrived\) => host\.frameRevealCap\(cap, strip, arrived\)/);
});

// --- Highlight state and async race (chips run for real) --------------------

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
const chipsOf = (strip) => strip.children.find((node) => node.className === 'draw-friend-chips')?.children || [];
const chipNamed = (strip, name) => chipsOf(strip).find((chip) => chip.children[1]?.textContent === name);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const friend = (id, name, total, disc) => ({ friendId: id, displayName: name, seal: { disc, initials: name[0] }, played: true, completedAt: 1, rounds: [{ slot: 0, targetId: 'country:Italy', total }] });
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };

function mountAll({ friends, fetchRound }) {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const painted = [];
  const scored = [];
  const widget = mountDrawFriendChips({
    host, date: '2026-12-10', slot: 0, targetId: 'country:Italy', ranked: true, ownInk: '#FF4D8D',
    ownRound: { total: 700, points: [[12, 42]] }, friends, fetchRound,
    renderAll: (people, selectedFriendId, reframe) => painted.push({ ids: people.map((person) => (person.you ? 'you' : person.friendId)), selectedFriendId, reframe }),
    renderScores: (round, who) => scored.push(who.name),
  });
  return { widget, painted, scored };
}
const roundFor = () => async (date, friendId, slot, target) => ({ targetId: target, seal: { disc: 'lime' }, round: { slot, points: [[friendId === 'ana' ? 13 : 14, 43]], total: 600 } });

test('highlight state: You by default, a chip highlights that friend, tapping again or You returns', async () => {
  const { widget, painted, scored } = mountAll({ friends: [friend('ana', 'Ana', 900, 'lime'), friend('ben', 'Ben', 500, 'cyan')], fetchRound: roundFor() });
  await settle();
  assert.deepEqual(painted.at(-1), { ids: ['you', 'ana', 'ben'], selectedFriendId: null, reframe: true }, 'every drawing at once, You highlighted, all-view framed');
  await chipNamed(widget.element, 'Ana').listeners.click();
  assert.deepEqual(painted.at(-1), { ids: ['you', 'ana', 'ben'], selectedFriendId: 'ana', reframe: true });
  assert.equal(scored.at(-1), 'Ana', 'score card follows selection');
  await chipNamed(widget.element, 'Ana').listeners.click();
  assert.equal(painted.at(-1).selectedFriendId, null, 'tapping the highlighted chip again returns to You');
  await chipNamed(widget.element, 'Ben').listeners.click();
  chipNamed(widget.element, 'You').listeners.click();
  assert.equal(painted.at(-1).selectedFriendId, null);
  assert.equal(scored.at(-1), 'You');
});

test('highlight layers: selected bright and painted last, the rest quiet, each in its seal colour with contrast text', () => {
  const people = [
    { you: true, points: [[1, 1]], ink: '#FF4D8D' },
    { friendId: 'ana', displayName: 'Ana', seal: { initials: 'AN' }, points: [[2, 2]], ink: SEAL_DISC_COLORS.blue },
    { friendId: 'ben', displayName: 'Ben', points: [[3, 3]], ink: SEAL_DISC_COLORS.gold },
    { friendId: 'cy', displayName: 'Cy', points: [], ink: SEAL_DISC_COLORS.red },
  ];
  const own = roundDrawingLayers(people, null, 'SG');
  assert.deepEqual(own.map((layer) => [layer.key, layer.selected]), [['ana', false], ['ben', false], ['you', true]]);
  assert.equal(own.at(-1).initials, 'SG', 'your tag carries your seal initials');
  const ana = roundDrawingLayers(people, 'ana');
  assert.deepEqual(ana.map((layer) => [layer.key, layer.selected]), [['you', false], ['ben', false], ['ana', true]]);
  assert.equal(ana.at(-1).initials, 'A');
  assert.equal(ana.at(-1).textColor, '#ffffff', 'white on navy');
  assert.equal(ana.find((layer) => layer.key === 'ben').textColor, '#000000', 'black on gold');
  assert.ok(!ana.some((layer) => layer.key === 'cy'), 'a round without points paints nothing');
});

// --- The painted window is the six-inline chip window (Sean, 2026-12-14) ----

const playerEntry = (score) => ({ you: true, score, displayName: 'You', seal: { initials: 'Y' }, points: [[12, 42]], ink: '#FF4D8D' });
const friendEntry = (id, score) => ({ friendId: id, displayName: id.toUpperCase(), score, seal: { initials: id[0] }, points: [[13, 43]], ink: SEAL_DISC_COLORS.green });
const ROUND_OF_EIGHT = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, index) => friendEntry(id, 900 - index * 10));

test('eight played people paint at most six layers, counting You', () => {
  const people = [playerEntry(100), ...ROUND_OF_EIGHT];
  const layers = roundDrawingLayers(people, null, 'SG');
  assert.equal(layers.length, 6);
  assert.deepEqual(layers.map((layer) => layer.key), ['a', 'b', 'c', 'd', 'e', 'you']);
  assert.deepEqual(layers.filter((layer) => layer.selected).map((layer) => layer.key), ['you']);
  // A shorter round is not capped.
  assert.equal(roundDrawingLayers([playerEntry(100), ...ROUND_OF_EIGHT.slice(0, 3)], null).length, 4);
});

test('selecting a friend ranked seventh paints their layer, keeps You, and keeps the cap at six', () => {
  const people = [playerEntry(100), ...ROUND_OF_EIGHT];
  const layers = roundDrawingLayers(people, 'g', 'SG');
  assert.equal(layers.length, 6);
  assert.deepEqual(layers.map((layer) => layer.key).sort(), ['a', 'b', 'c', 'd', 'g', 'you']);
  assert.equal(layers.at(-1).key, 'g', 'the pinned selection paints last, bright');
  assert.equal(layers.at(-1).selected, true);
  assert.ok(!layers.some((layer) => layer.key === 'e'), 'the lowest-ranked unpinned window member makes room');
  // An in-window pick leaves the same six painted.
  assert.deepEqual(roundDrawingLayers(people, 'b', 'SG').map((layer) => layer.key).sort(), ['a', 'b', 'c', 'd', 'e', 'you']);
  // Back to You is the plain window again.
  assert.deepEqual(roundDrawingLayers(people, null, 'SG').map((layer) => layer.key), ['a', 'b', 'c', 'd', 'e', 'you']);
});

// --- Top-friends pins fill the window (BRIEF-TOP-FRIENDS-PICKER.md) ----------

test('pinned friends fill the window first, in pin order, and rank fills the rest', () => {
  const people = [playerEntry(100), ...ROUND_OF_EIGHT];
  const layers = roundDrawingLayers(people, null, 'SG', ['f', 'd']);
  const keys = layers.map((layer) => layer.key);
  assert.equal(layers.length, 6);
  assert.deepEqual(keys.sort(), ['a', 'b', 'c', 'd', 'f', 'you']);
  assert.ok(keys.includes('f') && keys.includes('d'), 'both pins paint despite ranking below the plain window');
  assert.ok(!keys.includes('e') && !keys.includes('g'), 'rank fills only the remaining slots');
});

test('pin order is window priority: a swap-in drops the last pinned friend before an earlier one', () => {
  const people = [playerEntry(100), ...ROUND_OF_EIGHT];
  // Five pins fill every friend slot; rank order would have chosen a..e.
  const pinned = ['g', 'f', 'e', 'd', 'c'];
  assert.deepEqual(roundDrawingLayers(people, null, 'SG', pinned).map((layer) => layer.key).sort(), ['c', 'd', 'e', 'f', 'g', 'you']);
  // An out-of-window pick replaces the lowest-priority member, the last pin.
  const swapped = roundDrawingLayers(people, 'a', 'SG', pinned);
  assert.deepEqual(swapped.map((layer) => layer.key).sort(), ['a', 'd', 'e', 'f', 'g', 'you']);
  assert.equal(swapped.at(-1).key, 'a', 'the selection still paints last and bright');
  assert.ok(!swapped.some((layer) => layer.key === 'c'), 'the last pin is the one that makes room');
});

test('a pinned friend who did not play takes no slot; it passes to the next ranked player', () => {
  // f played but has no drawing this round; e is pinned and played.
  const people = [
    playerEntry(100),
    ...ROUND_OF_EIGHT.map((person) => (person.friendId === 'f' ? { ...person, points: [] } : person)),
  ];
  const layers = roundDrawingLayers(people, null, 'SG', ['f', 'e']);
  const keys = layers.map((layer) => layer.key).sort();
  assert.deepEqual(keys, ['a', 'b', 'c', 'd', 'e', 'you']);
  assert.ok(!layers.some((layer) => layer.key === 'f'));
});

test('an unknown or removed pin id is ignored, and no pins is exactly today\'s rank window', () => {
  const people = [playerEntry(100), ...ROUND_OF_EIGHT];
  assert.deepEqual(
    roundDrawingLayers(people, null, 'SG', ['removed-friend']).map((layer) => layer.key),
    roundDrawingLayers(people, null, 'SG').map((layer) => layer.key),
  );
  assert.deepEqual(
    roundDrawingLayers(people, null, 'SG', []).map((layer) => layer.key),
    roundDrawingLayers(people, null, 'SG').map((layer) => layer.key),
  );
});

test('async race: rounds that arrive after destroy() never paint into the next round', async () => {
  const pending = [];
  const { widget, painted } = mountAll({
    friends: [friend('ana', 'Ana', 900, 'lime')],
    fetchRound: (...args) => { const wait = deferred(); pending.push({ wait, args }); return wait.promise; },
  });
  assert.equal(pending.length, 1, 'only the friend who drew this round is fetched');
  widget.destroy(); // the player switched rounds mid-fetch
  const [, friendId, slot, target] = pending[0].args;
  pending[0].wait.resolve({ targetId: target, round: { slot, points: [[1, 1]], total: 1 }, friendId });
  await settle();
  assert.equal(painted.length, 0);
});

test('async race: a chip pick that resolves after destroy() paints nothing and scores nothing', async () => {
  const pending = [];
  const { widget, painted, scored } = mountAll({
    friends: [friend('ana', 'Ana', 900, 'lime')],
    fetchRound: () => { const wait = deferred(); pending.push(wait); return wait.promise; },
  });
  const click = chipNamed(widget.element, 'Ana').listeners.click();
  widget.destroy();
  for (const wait of pending) wait.resolve({ targetId: 'country:Italy', round: { slot: 0, points: [[1, 1]], total: 1 } });
  await click; await settle();
  assert.equal(painted.length, 0);
  assert.equal(scored.length, 0);
});

test('late friend rounds join quietly without moving the camera while a friend is selected', async () => {
  // The mount-time load hangs; the pick's own fetch answers at once.
  const calls = new Map();
  const pending = [];
  const { widget, painted } = mountAll({
    friends: [friend('ana', 'Ana', 900, 'lime'), friend('ben', 'Ben', 500, 'cyan')],
    fetchRound: (date, friendId, slot, target) => {
      const value = { targetId: target, round: { slot, points: [[5, 5]], total: 1 } };
      calls.set(friendId, (calls.get(friendId) || 0) + 1);
      if (calls.get(friendId) > 1) return Promise.resolve(value);
      const wait = deferred(); pending.push(() => wait.resolve(value)); return wait.promise;
    },
  });
  await chipNamed(widget.element, 'Ana').listeners.click();
  assert.deepEqual(painted.at(-1), { ids: ['you', 'ana'], selectedFriendId: 'ana', reframe: true });
  for (const resolve of pending) resolve();
  await settle();
  assert.deepEqual(painted.at(-1), { ids: ['you', 'ana', 'ben'], selectedFriendId: 'ana', reframe: false });
});

test('the reveal mount loads everyone at once without moving the camera; a chip tap then reframes', async () => {
  globalThis.document = fakeDocument();
  const host = document.createElement('div');
  const painted = [];
  const widget = mountDrawFriendChips({
    host, date: '2026-12-14', slot: 0, targetId: 'country:Italy', ownInk: '#FF4D8D', reframeOnLoad: false,
    ownRound: { total: 700, points: [[12, 42]] }, friends: [friend('ana', 'Ana', 900, 'lime'), friend('ben', 'Ben', 500, 'cyan')],
    fetchRound: roundFor(),
    renderAll: (people, selectedFriendId, reframe) => painted.push({ ids: people.map((person) => (person.you ? 'you' : person.friendId)), selectedFriendId, reframe }),
  });
  await settle();
  assert.deepEqual(painted.at(-1), { ids: ['you', 'ana', 'ben'], selectedFriendId: null, reframe: false }, 'all paint at mount, camera untouched');
  await chipNamed(widget.element, 'Ana').listeners.click();
  assert.deepEqual(painted.at(-1), { ids: ['you', 'ana', 'ben'], selectedFriendId: 'ana', reframe: true }, 'a chip tap reframes');
});

test('draw-mode drops friend summaries for a round the player already left', () => {
  assert.match(body(mode, 'function resetResultRoundFriends('), /roundFriendsGeneration\+\+;/);
  assert.match(body(mode, 'function mountRoundFriends('), /if \(generation !== roundFriendsGeneration \|\| !isShowingRound\(slot\)\) return;/);
});

// --- 6. Identity: one palette, migration, contrast --------------------------

test('one seal palette: exactly nine distinct discs, shared by client and worker', () => {
  assert.equal(Object.keys(SEAL_DISC_COLORS).length, 9);
  assert.equal(new Set(Object.values(SEAL_DISC_COLORS).map((hex) => hex.toLowerCase())).size, Object.keys(SEAL_DISC_COLORS).length);
  assert.deepEqual(SEAL_DISC_COLORS, { red: '#D9302A', orange: '#F07C1E', gold: '#C99A06', green: '#2E9B3E', cyan: '#16AEC2', blue: '#3864F0', violet: '#A07CF8', magenta: '#C23CC6', pink: '#F2559C' });
  assert.deepEqual([...WORKER_DISCS], Object.keys(SEAL_DISC_COLORS));
  for (const disc of Object.keys(SEAL_DISC_COLORS)) assert.equal(validateSeal({ disc }, new Set())?.disc, disc);
  // No second copy of the hex list anywhere it used to live.
  for (const path of ['../src/account/avatar.js', '../account-worker/src/progression.js', '../src/game/draw-ink.js', '../src/account/identity.js', '../src/account/customize.js']) {
    assert.doesNotMatch(source(path), /#FF4D8D|#22C7D6|#1e4e9c/i, path);
  }
  assert.match(source('../account-worker/src/progression.js'), /from '\.\.\/\.\.\/src\/account\/seal-palette\.js'/);
  assert.match(source('../src/account/identity.js'), /Disc: Object\.keys\(SEAL_DISCS\)\.map\(/);
});

test('migration: retired ids resolve on read, else non-pink ink becomes its disc, else a stable bright default; an explicit pick stays', () => {
  assert.equal(migrateSealIdentity('a', JSON.stringify({ v: 2, disc: 'forest' }), 'ink-red').disc, 'red', 'legacy ink wins when the stored value was not explicitly chosen');
  assert.equal(migrateSealIdentity('b', JSON.stringify({ v: 2, disc: 'navy' }), 'ink-violet').disc, 'violet', 'legacy ink becomes the disc');
  assert.equal(migrateSealIdentity('c', null, 'ink-pink').disc, stableSealDisc('c'), 'never picked: stable default');
  assert.equal(migrateSealIdentity('c', JSON.stringify({ v: 2, disc: 'navy' }), 'ink-pink').disc, stableSealDisc('c'));
  assert.equal(migrateSealIdentity('d', JSON.stringify({ v: 2, disc: 'navy', discChosen: true }), 'ink-red').disc, 'blue', 'a retired Customize pick resolves to blue');
  assert.equal(migrateSealIdentity('e', JSON.stringify({ v: 2, disc: 'cyan', discChosen: true }), 'ink-red').disc, 'cyan');
});

test('never-picked defaults are stable, bright, and spread (never everyone pink)', () => {
  const ids = Array.from({ length: 200 }, (_, index) => `account-${index}`);
  for (const id of ids) {
    assert.equal(stableSealDisc(id), stableSealDisc(id));
    assert.ok(BRIGHT_SEAL_DISCS.includes(stableSealDisc(id)));
  }
  assert.equal(new Set(ids.map(stableSealDisc)).size, BRIGHT_SEAL_DISCS.length, 'every bright disc is used');
});

test('identitySeal keeps the migrated disc even when the rest of a stored seal falls back', () => {
  // A motif the reader cannot see as earned fails validation.
  const seal = identitySeal('x', JSON.stringify({ v: 2, disc: 'navy', motif: 'plane', initials: 'xy' }), 'ink-gold', new Set());
  assert.equal(seal.disc, 'gold');
  assert.equal(identitySeal('x', JSON.stringify({ v: 2, disc: 'navy', motif: 'plane', initials: 'xy' }), 'ink-gold', new Set(['frequent-flyer'])).initials, 'XY');
});

test('contrast text flips at the real white/black crossover, both sides, by WCAG ratio', () => {
  // L = sqrt(0.0525) - 0.05 is where white and black have equal contrast.
  assert.ok(Math.abs(contrastRatio('#ffffff', '#000000') - 21) < 1e-9);
  assert.ok(CONTRAST_CROSSOVER > 0.1791 && CONTRAST_CROSSOVER < 0.1792);
  // #757575 sits just under the crossover (L 0.1779), #767676 just over (0.1812).
  assert.ok(relativeLuminance('#757575') < CONTRAST_CROSSOVER && relativeLuminance('#767676') > CONTRAST_CROSSOVER);
  assert.equal(contrastTextColor('#757575'), '#ffffff');
  assert.equal(contrastTextColor('#767676'), '#000000');
  for (const hex of Object.values(SEAL_DISC_COLORS)) {
    const chosen = contrastTextColor(hex);
    const other = chosen === '#ffffff' ? '#000000' : '#ffffff';
    assert.ok(contrastRatio(hex, chosen) >= contrastRatio(hex, other), hex);
  }
});

test('one contrast helper serves chips, globe seal tags, and seal initials', () => {
  assert.match(source('../src/modes/daily-draw-friends.js'), /import \{ contrastTextColor \} from '\.\.\/account\/seal-palette\.js';/);
  assert.match(source('../src/modes/daily-draw-friends.js'), /--seal-text:\$\{contrastTextColor\(ink\)\}/);
  assert.match(source('../src/account/avatar.js'), /fill: contrastTextColor\(SEAL_DISCS\[config\.disc\], '#f6edd8', '#21152f'\)/);
  // The Pin friend pin medallion is a seal too.
  assert.match(source('../src/globe/pin.js'), /g\.fillStyle = discColor \? contrastTextColor\(discColor, '#f6edd8', '#21152f'\) : '#1a1206';/);
  // Seal initials stay cream on the dark discs and flip dark on bright ones.
  assert.equal(contrastTextColor(SEAL_DISC_COLORS.blue, '#f6edd8', '#21152f'), '#f6edd8');
  assert.equal(contrastTextColor(SEAL_DISC_COLORS.green, '#f6edd8', '#21152f'), '#21152f');
});

test('no ink option remains in Customize', () => {
  const identity = source('../src/account/identity.js');
  const customize = source('../src/account/customize.js');
  assert.doesNotMatch(identity, /Outline: \[|kind === 'Outline'|'Outline'\]|>Ink<|outline-swatch|DRAW_INKS|isOutlineOwned/);
  assert.doesNotMatch(customize, /Outline: \[|kind === 'Outline'|'Outline'\]|>Ink<|outline-swatch|DRAW_INKS|isOutlineOwned/);
  assert.match(customize, /\['Seal', 'Titles', 'Banners'\]\.map/);
  assert.doesNotMatch(source('../src/game/draw-ink.js'), /DRAW_INKS|isOutlineOwned|outlineId/);
});

test('every surface that renders a friend reads the migrated seal', () => {
  const friends = source('../account-worker/src/friends.js');
  assert.doesNotMatch(friends, /normalizeSeal\(|friendOutlineId|outlineId: await/);
  // Pin friends, Sketch friends, friend round, friends list.
  assert.equal(friends.match(/identitySeal\(/g).length, 4);
  assert.match(source('../account-worker/src/progression.js'), /const avatar = identitySeal\(accountId, loadout\?\.avatar_json, loadout\?\.outline_id,/);
});

// --- 7. Declutter -----------------------------------------------------------

test('results declutter: slim shared headline on Sketch and Pin, no tap-to-compare label, no similarity on the card', () => {
  assert.match(page, /<header class="draw-results-head result-line glass"><p class="result-score"><span id="draw-result-label">Sketch<\/span> · <b id="draw-result-score">0<\/b><\/p>/);
  assert.match(page, /<header class="results-hero"><p class="result-score"><span id="result-eyebrow">Pin<\/span><b id="total-score">0<\/b><\/p><\/header>/);
  assert.match(page, /<p class="results-meta"><span id="result-streak" class="streak"><\/span><span id="result-rank" class="result-rank"><\/span><\/p>/);
  assert.doesNotMatch(source('../src/modes/daily-game.js'), /results-title|TODAY'S RESULT/);
  const friendsSource = source('../src/modes/daily-draw-friends.js');
  assert.match(friendsSource, /if \(ranked\) strip\.append\(chips\); else strip\.append\(title, chips\);/);
  assert.match(body(mode, 'function renderResultCard('), /renderRoundScores\(score, \{ components: ui\.resultComponents \}, true\);/);
  assert.match(body(mode, 'function renderResultPills('), /\$\{entry \? Number\(entry\.score\.total\) \|\| 0 : '–'\}<\/button>/);
  const css = source('../src/styles/game.css');
  assert.match(css, /\.draw-result-actions \.primary, \.draw-result-actions \.review-pill, \.results-card \.results-actions \.primary \{ min-height: 40px; \}/);
  assert.match(css, /\.result-line \.result-score b \{ color: var\(--gold\); font: inherit;/);
});
