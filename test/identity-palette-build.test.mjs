import assert from 'node:assert/strict';
import test from 'node:test';
import { SEAL_DISC_COLORS, SEAL_DISC_IDS, resolveSealDisc } from '../src/account/seal-palette.js';
import { assignRevealLineStyles } from '../src/game/draw-line-styles.js';

test('the identity palette is the specified nine inks and migrates only retired ids', () => {
  assert.deepEqual(SEAL_DISC_IDS, ['red', 'orange', 'gold', 'green', 'cyan', 'blue', 'violet', 'magenta', 'pink']);
  assert.deepEqual(SEAL_DISC_COLORS, { red: '#D9302A', orange: '#F07C1E', gold: '#C99A06', green: '#2E9B3E', cyan: '#16AEC2', blue: '#3864F0', violet: '#A07CF8', magenta: '#C23CC6', pink: '#F2559C' });
  for (const [oldId, nextId] of Object.entries({ navy: 'blue', burgundy: 'red', forest: 'green', lime: 'green', charcoal: 'blue' })) assert.equal(resolveSealDisc(oldId), nextId);
  for (const id of SEAL_DISC_IDS) assert.equal(resolveSealDisc(id), id);
});

test('reveal styles are transient, collision-only, and never pattern the viewer line', () => {
  const noCollision = assignRevealLineStyles([{ key: 'you', you: true, color: '#D9302A' }, { key: 'friend', color: '#3864F0' }]);
  assert.deepEqual(noCollision.map((line) => line.lineStyle.name), ['solid', 'solid']);
  const collision = assignRevealLineStyles([{ key: 'you', you: true, color: '#D9302A' }, { key: 'friend', color: '#D9302A' }]);
  assert.deepEqual(collision.map((line) => line.lineStyle.name), ['solid', 'dash']);
  assert.deepEqual(Object.keys(collision[0]).sort(), ['color', 'key', 'lineStyle', 'you']);
});
