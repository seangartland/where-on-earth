import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('pin module loads and exposes the cluster resolver', async () => {
  const module = await import('../src/globe/pin.js');
  assert.equal(typeof module.resolveVisiblePinClusters, 'function');
});

test('pin.js imports projectToScreen from scene.js', async () => {
  const source = await readFile(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  assert.match(source, /import\s*\{[^}]*projectToScreen[^}]*\}\s*from '\.\/scene\.js'/s);
});
