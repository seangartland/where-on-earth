import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

class Node {
  constructor(tag) { this.tagName = tag; this.children = []; this.listeners = {}; this.style = { setProperty() {} }; }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  remove() { this.removed = true; }
  focus() { this.focused = true; }
}
const store = new Map();
globalThis.document = { createElement: (tag) => new Node(tag), createElementNS: (ns, tag) => new Node(tag) };
globalThis.sessionStorage = { getItem: (key) => store.get(key) || null, setItem: (key, value) => store.set(key, value) };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
const { showLevelUp } = await import('../src/account/level-up.js');

const profile = { level: 5, levelSpan: 180, xpIntoLevel: 20, xpToNext: 160, loadout: { avatar: {} }, displayName: 'Sean' };
const award = { levelBefore: 1, levelAfter: 5, total: 340 };
const find = (node, name) => node.children.find((child) => child.className === name);

test('level up shows once for an award key, including a results re-render', () => {
  store.clear(); const host = new Node('main');
  assert.ok(showLevelUp({ award, profile, mode: 'pin', date: '2026-12-18', host }));
  assert.equal(showLevelUp({ award, profile, mode: 'pin', date: '2026-12-18', host }), null);
});

test('multi-level level up merges unlocks and caps tickets at three', () => {
  store.clear(); const host = new Node('main');
  const overlay = showLevelUp({ award: { ...award, levelAfter: 10 }, profile: { ...profile, level: 10 }, mode: 'pin', date: '2026-12-19', host });
  const card = overlay.children[1]; const tickets = find(card, 'level-up-tickets');
  assert.equal(tickets.children.length, 3);
  assert.equal(tickets.children[2].children[0].textContent, '+2 more');
});

test('a level without an unlock has no ticket element', () => {
  store.clear(); const host = new Node('main');
  const overlay = showLevelUp({ award: { levelBefore: 10, levelAfter: 11, total: 100 }, profile: { ...profile, level: 11 }, mode: 'pin', date: '2026-12-20', host });
  assert.equal(find(overlay.children[1], 'level-up-tickets'), undefined);
});

test('Sketch checks the same level transition before opening the shared stamp', () => {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  // K8: the overlay is queued until the sheet settles, as Pin's queueLevelUp.
  assert.match(source, /function queueSketchLevelUp\(epoch, award, profile, returnFocus\)/);
  assert.match(source, /profile && award\?\.levelAfter > award\?\.levelBefore/);
  assert.match(source, /setTimeout\(open, Math\.max\(0, settledAt - performance\.now\(\)\)\)/);
  assert.match(source, /mode: 'sketch'/);
  assert.doesNotMatch(source, /showSketchLevelUp/);
});
