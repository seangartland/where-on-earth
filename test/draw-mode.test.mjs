import assert from 'node:assert/strict';
import test from 'node:test';
import { selectDrawTargets } from '../src/game/draw-selection.js';

test('draw sessions contain five diverse targets with no repeated country', () => {
  const targets = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: String(i), source: i < 7 ? 'country' : 'extent', country: i < 7 ? `C${i}` : null, areaKm2: 30000 + i * 10000, boundingCap: { radiusDeg: 10 + i * 3 } }));
  const selected = selectDrawTargets(targets, () => 0.5);
  assert.equal(selected.length, 5);
  assert.equal(selected.filter((x) => x.source === 'country').length, 3);
  assert.equal(new Set(selected.filter((x) => x.country).map((x) => x.country)).size, 3);
});
