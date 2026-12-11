import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const asset = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}`, import.meta.url)));

// The Small Extents (test) Draw mode was removed on 2026-12-11 (Sean:
// the Daily now covers extents). What remains of its test is the guard
// for the main Draw pool that the small pool was folded into on
// 2026-12-08: the main pool floor, the obscurity cuts, and Mauritius
// appearing once, as the country.
test('main Draw pool keeps the folded-in small-pool guard rules', () => {
  const main = asset('draw-targets.json');
  const small = asset('draw-targets-small.json');
  assert.equal(main.rules.minAreaKm2, 1000);
  assert.equal(small.rules.minAreaKm2, 1000);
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
  const mainIds = new Set(main.targets.map((target) => target.id));
  // Every small-pool target folded into the main pool except the
  // Mauritius extent, which duplicates the country:Mauritius target.
  assert.ok(small.targets.every((target) => target.id === 'extent:mauritius' || mainIds.has(target.id)), 'small-pool targets are in the main pool');
  assert.ok(!mainIds.has('extent:mauritius') && mainIds.has('country:Mauritius'), 'Mauritius appears once, as the country');
  assert.ok(excluded.every((id) => !mainIds.has(id)), 'the obscurity cuts stay out of the main pool too');
});

test('Draw mode loads only the main pool source', () => {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(source, /main: 'assets\/draw-targets\.json'/);
  assert.doesNotMatch(source, /draw-targets-small\.json/);
  assert.doesNotMatch(source, /smallEntry/);
});
