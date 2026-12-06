import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// outlines.js cannot be imported directly in node (it imports three and
// three/addons, which are browser-only here), so decodeCountries, ringBox
// and mergeBoxes are extracted from source, the same technique
// test/daily-streak.test.mjs uses for finishStreakForDate. ringExtent is a
// free variable in decodeCountries (imported from surface.js, which also
// cannot be imported in node); a stub stands in since this test only checks
// that each CA- key resolves to real unit geometry, not ring extents.
const outlinesSource = readFileSync(new URL('../src/globe/outlines.js', import.meta.url), 'utf8');
function extract(startMarker) {
  const start = outlinesSource.indexOf(startMarker);
  const end = outlinesSource.indexOf('\n}\n', start) + 2;
  return outlinesSource.slice(start, end).replace('export ', '');
}
const decodeCountries = new Function('ringExtent', `
${extract('function ringBox(pts) {')}
${extract('function mergeBoxes(boxes) {')}
${extract('function decodeCountries(topo) {')}
return decodeCountries;
`)(() => 0);

const topo = JSON.parse(readFileSync(new URL('../assets/ca-provinces.topo.json', import.meta.url), 'utf8'));
const data = decodeCountries(topo);

test('assets/ca-provinces.topo.json decodes through decodeCountries to geometry for all 13 CA- keys', () => {
  const expectedKeys = ['CA-BC', 'CA-AB', 'CA-SK', 'CA-MB', 'CA-ON', 'CA-QC', 'CA-NB', 'CA-YT', 'CA-NU', 'CA-NL', 'CA-NS', 'CA-NT', 'CA-PE'];
  assert.deepEqual(Object.keys(data.keys).sort(), expectedKeys.slice().sort());
  for (const key of expectedKeys) {
    const ids = data.keys[key];
    assert.ok(ids && ids.length, `${key} has no member units`);
    for (const id of ids) {
      const unit = data.units.find((u) => u.id === id);
      assert.ok(unit, `${key} unit ${id} has no decoded geometry`);
      assert.ok(unit.polys.length, `${key} unit ${id} decoded with no polygons`);
    }
  }
});

test('CA-PE (Prince Edward Island) decodes to a bounded polygon', () => {
  const ids = data.keys['CA-PE'];
  const unit = data.units.find((u) => u.id === ids[0]);
  assert.ok(unit.box.every(Number.isFinite));
  assert.ok(unit.polys[0][0].pts.length > 2);
});
