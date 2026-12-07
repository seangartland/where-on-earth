import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUpdateWatch } from '../src/core/update-watch.js';

function makeWatch({ build = 'old', mode = 'start', version = { build: 'new' }, fails = false } = {}) {
  const items = new Map();
  let reloads = 0;
  const watch = createUpdateWatch({
    build,
    fetchVersion: async () => {
      if (fails) throw new Error('offline');
      return version;
    },
    getMode: () => mode,
    storage: { getItem: (key) => items.get(key) || null, setItem: (key, value) => items.set(key, value) },
    reload: () => { reloads += 1; },
  });
  return { watch, setMode: (value) => { mode = value; }, reloads: () => reloads };
}

test('matching build does nothing', async () => {
  const subject = makeWatch({ version: { build: 'old' } });
  assert.equal(await subject.watch.check(), false);
  assert.equal(subject.reloads(), 0);
});

test('a new build reloads once and the guard blocks it again', async () => {
  const subject = makeWatch();
  assert.equal(await subject.watch.check(), true);
  assert.equal(await subject.watch.check(), false);
  assert.equal(subject.reloads(), 1);
});

test('a version fetch failure does nothing', async () => {
  const subject = makeWatch({ fails: true });
  assert.equal(await subject.watch.check(), false);
  assert.equal(subject.reloads(), 0);
});

test('an update waits for an active round and reloads at a menu', async () => {
  const subject = makeWatch({ mode: 'guess' });
  assert.equal(await subject.watch.check(), false);
  assert.equal(subject.reloads(), 0);
  subject.setMode('start');
  assert.equal(subject.watch.onModeChange(), true);
  assert.equal(subject.reloads(), 1);
});
