import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDateKey } from '../src/core/format.js';

globalThis.location ??= new URL('https://where-on.earth/');
const { pinState } = await import('../src/modes/daily-split.js');

function withGameStorage(value, run) {
  const previousStorage = globalThis.localStorage;
  let raw = JSON.stringify(value);
  globalThis.localStorage = {
    getItem() { return raw; },
    setItem(_, next) { raw = next; },
  };
  try {
    run();
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
}

test('Pin tile reads a partially played Daily as in progress with rounds and points so far', () => {
  const today = localDateKey();
  withGameStorage({
    date: today,
    complete: false,
    results: [{ score: 412 }, { score: 400 }],
  }, () => {
    assert.equal(pinState(), 'In progress · 2 of 5 · 812 pts');
  });
});

test('Pin tile stays "Not played yet" for a stored game with zero finished rounds', () => {
  const today = localDateKey();
  withGameStorage({
    date: today,
    complete: false,
    results: [],
  }, () => {
    assert.equal(pinState(), 'Not played yet');
  });
});

test('Pin tile stays "Not played yet" for no stored game or a stored game from another day', () => {
  const yesterday = localDateKey(new Date(new Date().setDate(new Date().getDate() - 1)));
  withGameStorage(null, () => {
    assert.equal(pinState(), 'Not played yet');
  });
  withGameStorage({
    date: yesterday,
    complete: false,
    results: [{ score: 900 }],
  }, () => {
    assert.equal(pinState(), 'Not played yet');
  });
});

test('Pin tile reads a complete Daily as played with the full score, unchanged', () => {
  const today = localDateKey();
  withGameStorage({
    date: today,
    complete: true,
    results: [{ score: 412 }, { score: 400 }, { score: 950 }, { score: 300 }, { score: 500 }],
  }, () => {
    assert.equal(pinState(), 'Played · 2,562 pts');
  });
});
