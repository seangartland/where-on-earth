import assert from 'node:assert/strict';
import test from 'node:test';
import { DRAW_INK_KEY, clearDrawInk, drawInkColor, friendDrawInkColor, hasDrawInkMirror, ownDrawSealInitials, syncDrawInk } from '../src/game/draw-ink.js';
import { SEAL_DISC_COLORS, stableSealDisc } from '../src/account/seal-palette.js';

function withStorage(run) {
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  try { run(values); } finally { delete globalThis.localStorage; }
}

test('the Sketch line is the signed-in seal colour, mirrored on profile load; signed out it is pink', () => withStorage(() => {
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.pink);
  assert.equal(hasDrawInkMirror(), false);
  syncDrawInk({ avatar: { v: 2, disc: 'cyan', initials: null } }, 'Sean Gartland');
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.cyan);
  assert.equal(ownDrawSealInitials(), 'SG');
  syncDrawInk({ avatar: { v: 2, disc: 'forest', initials: 'sx' } });
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.forest);
  assert.equal(ownDrawSealInitials(), 'SX');
  syncDrawInk({ avatar: { disc: 'not-a-disc' } });
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.forest, 'an unknown disc never overwrites the mirror');
  clearDrawInk();
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.pink, 'sign-out clears it');
}));

test('the old ink key and outline ids no longer colour anything', () => withStorage((values) => {
  values.set('woe-draw-ink', 'ink-gold');
  assert.equal(DRAW_INK_KEY, 'woe-draw-seal');
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.pink);
  assert.equal(friendDrawInkColor({ outlineId: 'ink-lime' }), null);
}));

test('a friend line is their seal disc, else the worker stable default for their id', () => {
  assert.equal(friendDrawInkColor({ friendId: 'b', seal: { disc: 'lime' } }), SEAL_DISC_COLORS.lime);
  assert.equal(friendDrawInkColor({ friendId: 'b', loadout: { avatar: { disc: 'navy' } } }), SEAL_DISC_COLORS.navy);
  assert.equal(friendDrawInkColor({ friendId: 'c' }), SEAL_DISC_COLORS[stableSealDisc('c')]);
  assert.equal(friendDrawInkColor({}), null);
});
