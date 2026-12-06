import assert from 'node:assert/strict';
import test from 'node:test';
import { totalDrawScore } from '../src/game/draw-scoring.js';
import { calibrationRows } from './fixtures/draw-scoring-battery.mjs';

test('v3 calibration battery keeps seeded components and applies weighted totals', () => {
  const expectedTotals = [881, 740, 830, 763, 717, 930, 990];
  calibrationRows.forEach(([name, size, shape, location], index) => {
    assert.equal(totalDrawScore(size / 1000, shape / 1000, location / 1000), expectedTotals[index], name);
  });
});
