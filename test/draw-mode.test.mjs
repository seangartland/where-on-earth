import assert from 'node:assert/strict';
import test from 'node:test';
import { DRAW_EXPLAINER_SEEN_KEY, shouldShowDrawExplainer } from '../src/game/draw-explainer.js';
import { selectDrawTargets } from '../src/game/draw-selection.js';
import { readFileSync } from 'node:fs';

test('draw sessions contain five diverse targets with no repeated country', () => {
  const targets = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: String(i), source: i < 7 ? 'country' : 'extent', country: i < 7 ? `C${i}` : null, areaKm2: 30000 + i * 10000, boundingCap: { radiusDeg: 10 + i * 3 } }));
  const selected = selectDrawTargets(targets, () => 0.5);
  assert.equal(selected.length, 5);
  assert.equal(selected.filter((x) => x.source === 'country').length, 3);
  assert.equal(new Set(selected.filter((x) => x.country).map((x) => x.country)).size, 3);
});

test('draw reveal frames the padded cap covering the submitted stroke and target', () => {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(source, /const drawingCap = boundingCap\(vectors\.map\(vectorToLonLat\)\);/);
  assert.match(source, /const cap = combinedBoundingCap\(drawingCap, targetCap\);/);
  assert.match(source, /host\.frameRevealCap\(\{ \.\.\.cap, radiusDeg: Math\.min\(80, cap\.radiusDeg \+ 4\) \}\);/);
});

test('draw explainer shows only until its seen flag is stored', () => {
  const storage = new Map();
  const localStorage = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  assert.equal(shouldShowDrawExplainer(localStorage), true);
  localStorage.setItem(DRAW_EXPLAINER_SEEN_KEY, '1');
  assert.equal(shouldShowDrawExplainer(localStorage), false);
});
