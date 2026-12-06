import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Sketch reader calls the worker draw session route', () => {
  const client = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  assert.match(client, /\/v1\/daily\/draw\/session/);
  assert.doesNotMatch(client, /\/v1\/daily-draw\/session/);
  const worker = readFileSync(new URL('../account-worker/src/friends.js', import.meta.url), 'utf8');
  assert.match(worker, /pathname === '\/v1\/daily\/draw\/session'/);
});

test('Pin share line uses the pin deep link without www', () => {
  const daily = readFileSync(new URL('../src/modes/daily-game.js', import.meta.url), 'utf8');
  assert.match(daily, /where-on\.earth\/pin \u{1F4CD}/u);
  assert.doesNotMatch(daily, /www\.where-on\.earth/);
});
