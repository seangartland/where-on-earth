import test from 'node:test';
import assert from 'node:assert/strict';
import { idlePrefetchAllowed, insetFetchLimit, servedRungIndex, zoomStage1 } from '../src/globe/inset-policy.js';

test('zoom stage 1 is opt-in via ?zoom=2 only', () => {
  assert.equal(zoomStage1('?zoom=2'), true);
  assert.equal(zoomStage1('?trace=1&zoom=2'), true);
  assert.equal(zoomStage1(''), false);
  assert.equal(zoomStage1('?zoom=1'), false);
  assert.equal(zoomStage1('?zoom=3'), false);
  assert.equal(zoomStage1('?sat=woet'), false);
  assert.equal(zoomStage1(undefined), false);
  assert.equal(zoomStage1(null), false);
});

test('slow mode keeps the requested rung and visible burst while disabling idle prefetch', () => {
  const ladder = [5, 7, 8, 9];
  assert.equal(servedRungIndex(ladder, 9, false), 3);
  assert.equal(insetFetchLimit(true, 12, 18), 18);
  assert.equal(idlePrefetchAllowed(true), false);
  assert.equal(servedRungIndex(ladder, 9, true), 2, 'Save Data remains the explicit quality demotion');
});
