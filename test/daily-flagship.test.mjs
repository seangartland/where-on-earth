import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

globalThis.location = new URL('https://where-on.earth/');

function response(status, data) {
  return { status, ok: status >= 200 && status < 300, json: async () => data };
}

test('the client reads the flagship from the same route the worker exposes', () => {
  const client = readFileSync(new URL('../src/modes/daily-hub.js', import.meta.url), 'utf8');
  assert.match(client, /\/v1\/daily\/flagship/);
  const worker = readFileSync(new URL('../account-worker/src/index.js', import.meta.url), 'utf8');
  assert.match(worker, /pathname === '\/v1\/daily\/flagship'/);
});

test('fetchFlagship defaults to Pin when the read fails', async () => {
  globalThis.fetch = async () => { throw new Error('network down'); };
  const { fetchFlagship } = await import('../src/modes/daily-hub.js');
  assert.equal(await fetchFlagship(), 'pin');
});

test('fetchFlagship defaults to Pin on a malformed or missing value', async () => {
  globalThis.fetch = async () => response(200, {});
  const { fetchFlagship } = await import('../src/modes/daily-hub.js');
  assert.equal(await fetchFlagship(), 'pin');
  globalThis.fetch = async () => response(200, { flagship: 'carrier-pigeon' });
  assert.equal(await fetchFlagship(), 'pin');
});

test('fetchFlagship returns Sketch once the worker has promoted it', async () => {
  globalThis.fetch = async () => response(200, { flagship: 'sketch' });
  const { fetchFlagship } = await import('../src/modes/daily-hub.js');
  assert.equal(await fetchFlagship(), 'sketch');
});
