import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '?extent-postcards=1' };

const manifest = JSON.parse(readFileSync(new URL('../assets/extent-postcards/manifest.json', import.meta.url), 'utf8'));
const { extentPostcardFor, setExtentPostcards } = await import('../src/meta/extent-postcards.js');

test('Phase 1 manifest has the approved eleven complete postcard assets', () => {
  assert.equal(manifest.version, 1);
  assert.equal(manifest.phase, 1);
  // Alps dropped (Sean, 2026-12-06): it is a line extent, so the postcard
  // gate (polygon only) could never have rendered it.
  assert.equal(manifest.selection.length, 11);
  assert.deepEqual(Object.keys(manifest.cards).sort(), [...manifest.selection].sort());

  for (const id of manifest.selection) {
    const card = manifest.cards[id];
    assert.equal(card.id, id);
    assert.equal(card.coverage.status, 'complete');
    assert.ok(existsSync(new URL(`../${card.full}`, import.meta.url)));
    assert.ok(existsSync(new URL(`../${card.thumbnail}`, import.meta.url)));
  }
});

test('extent postcard flag only serves manifest-backed polygon extents', () => {
  setExtentPostcards(manifest);
  assert.equal(extentPostcardFor({ id: 'namib', kind: 'extent', extentType: 'polygon' })?.id, 'namib');
  assert.equal(extentPostcardFor({ id: 'namib', kind: 'extent', extentType: 'line' }), null);
  assert.equal(extentPostcardFor({ id: 'namib', kind: 'city', extentType: 'polygon' }), null);
});
