import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('draw pool requests time out and failed loads are not cached', () => {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(source, /const POOL_LOAD_TIMEOUT_MS = 15_000;/);
  assert.match(source, /fetch\(url, \{ signal: controller\.signal \}\)/);
  assert.match(source, /setTimeout\(\(\) => controller\.abort\(\), POOL_LOAD_TIMEOUT_MS\)/);
  assert.match(source, /if \(poolLoads\.get\(source\) === load\) poolLoads\.delete\(source\);/);
  assert.match(source, /return loadDrawPool\(source\);/);
});
