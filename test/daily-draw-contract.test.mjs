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

test('Pin share line uses the full pin deep link so message apps make it tappable', () => {
  const format = readFileSync(new URL('../src/core/format.js', import.meta.url), 'utf8');
  assert.match(format, /PIN_SHARE_LINE = 'https:\/\/where-on\.earth\/pin \u{1F4CD}'/u);
  const daily = readFileSync(new URL('../src/modes/daily-game.js', import.meta.url), 'utf8');
  assert.match(daily, /PIN_SHARE_LINE/);
  assert.doesNotMatch(daily, /www\.where-on\.earth/);
});
