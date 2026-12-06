import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const asset = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}`, import.meta.url)));

test('small Draw pool is extent-only and keeps the main pool untouched', () => {
  const main = asset('draw-targets.json');
  const small = asset('draw-targets-small.json');
  assert.equal(main.rules.minAreaKm2, 5000);
  assert.equal(small.rules.minAreaKm2, 1000);
  assert.ok(small.targets.length >= 5);
  assert.ok(small.targets.every((target) => target.source === 'extent' && target.areaKm2 >= 1000 && target.areaKm2 < 5000));
  const excluded = [
    'extent:sognefjord',
    'extent:tonle-sap',
    'extent:qinghai-lake',
    'extent:lake-van',
    'extent:lencois-maranhenses',
    'extent:oresund',
    'extent:jeju',
    'extent:lake-chad',
  ];
  const ids = new Set(small.targets.map((target) => target.id));
  assert.equal(small.targets.length, 17);
  assert.ok(excluded.every((id) => !ids.has(id)));
  assert.ok(['extent:socotra', 'extent:shetland', 'extent:reunion'].every((id) => ids.has(id)));
});

test('Draw mode parameterizes its existing flow by pool source', () => {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(source, /main: 'assets\/draw-targets\.json'/);
  assert.match(source, /small: 'assets\/draw-targets-small\.json'/);
  assert.match(source, /startDrawMode\(poolSource = activePoolSource\)/);
});
