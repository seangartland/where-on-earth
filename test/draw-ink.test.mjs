import assert from 'node:assert/strict';
import test from 'node:test';
import { DRAW_INKS, DRAW_INK_KEY, drawInkColor, friendDrawInkColor, isOutlineOwned, syncDrawInk } from '../src/game/draw-ink.js';

test('draw ink palette has seven distinct, high-separation colors', () => {
  assert.equal(DRAW_INKS.length, 7);
  assert.equal(new Set(DRAW_INKS.map(([, , color]) => color)).size, 7);
  assert.deepEqual(DRAW_INKS.map(([, , color]) => color), ['#FF4D8D', '#FF8A3D', '#FFC93D', '#3D7BFF', '#9D6BFF', '#8CE83D', '#FF3B30']);
});

test('draw ink ownership gates match levels and achievement ids', () => {
  const none = new Set();
  for (const id of ['ink-pink', 'ink-orange', 'ink-gold']) assert.equal(isOutlineOwned(id, 1, none), true);
  assert.equal(isOutlineOwned('ink-blue', 4, none), false); assert.equal(isOutlineOwned('ink-blue', 5, none), true);
  assert.equal(isOutlineOwned('ink-violet', 9, none), false); assert.equal(isOutlineOwned('ink-violet', 10, none), true);
  assert.equal(isOutlineOwned('ink-lime', 1, new Set(['sharp-eye'])), true);
  assert.equal(isOutlineOwned('ink-red', 1, new Set(['around-the-world'])), true);
});

test('draw ink uses saved loadout, then local mirror, then pink', () => {
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  assert.equal(drawInkColor(), '#FF4D8D');
  values.set(DRAW_INK_KEY, 'ink-gold'); assert.equal(drawInkColor(), '#FFC93D');
  assert.equal(drawInkColor({ outlineId: 'ink-blue' }), '#3D7BFF');
  syncDrawInk({ outlineId: 'ink-red' }); assert.equal(drawInkColor(), '#FF3B30');
  delete globalThis.localStorage;
});

test('friend draw ink only resolves known friend outlines', () => {
  assert.equal(friendDrawInkColor({ outlineId: 'ink-lime' }), '#8CE83D');
  assert.equal(friendDrawInkColor({ outlineId: 'unknown' }), null);
  assert.equal(friendDrawInkColor({}), null);
});
