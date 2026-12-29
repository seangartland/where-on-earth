import test from 'node:test';
import assert from 'node:assert/strict';
import { idlePrefetchAllowed, insetFetchLimit, servedRungIndex, zoomStage1 } from '../src/globe/inset-policy.js';

test('zoom stage 1 is the default; ?zoom=0 is the escape hatch', () => {
  assert.equal(zoomStage1(''), true, 'no param: stage 1 on');
  assert.equal(zoomStage1(undefined), true);
  assert.equal(zoomStage1(null), true);
  assert.equal(zoomStage1('?zoom=2'), true, 'the A/B link keeps meaning on');
  assert.equal(zoomStage1('?trace=1&zoom=2'), true);
  assert.equal(zoomStage1('?sat=woet'), true, 'an unrelated param does not opt out');
  assert.equal(zoomStage1('?zoom=1'), true, 'only the explicit 0 opts out');
  assert.equal(zoomStage1('?zoom=3'), true);
  assert.equal(zoomStage1('?zoom=0'), false, 'escape hatch: pre-stage-1 behaviour');
  assert.equal(zoomStage1('?trace=1&zoom=0'), false);
});

test('slow mode keeps the requested rung and visible burst while disabling idle prefetch', () => {
  const ladder = [5, 7, 8, 9];
  assert.equal(servedRungIndex(ladder, 9, false), 3);
  assert.equal(insetFetchLimit(true, 12, 18), 18);
  assert.equal(idlePrefetchAllowed(true), false);
  assert.equal(servedRungIndex(ladder, 9, true), 2, 'Save Data remains the explicit quality demotion');
});
