import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { localDateKey } from '../src/core/format.js';

globalThis.location ??= new URL('https://where-on.earth/');
const { sketchState } = await import('../src/modes/daily-split.js');

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

test('no daily-hub module, screen, or CSS references remain in src', () => {
  const srcDir = new URL('../src/', import.meta.url).pathname;
  for (const file of walk(srcDir)) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /daily-hub|dailyHub|openDailyHub|createDailyHub|DAILY_HUB/, file);
  }
  assert.throws(() => read('src/modes/daily-hub.js'), /ENOENT/);
  assert.doesNotMatch(read('src/core/config.js'), /DAILY_HUB_FLAGSHIP/);
});

test('home halves are direct buttons wired to Pin and Sketch launch, not links', () => {
  const split = read('src/modes/daily-split.js');
  assert.match(split, /<button type="button" class="daily-split__half daily-split__pin"/);
  assert.match(split, /<button type="button" class="daily-split__half daily-split__sketch"/);
  assert.doesNotMatch(split, /href="\/pin"|href="\/sketch"/);
  assert.match(split, /splitEls\.pin\.addEventListener\('click', \(\) => onPin\?\.\(\)\)/);
  assert.match(split, /splitEls\.sketch\.addEventListener\('click', \(\) => launchDailySketch\(\)\)/);
  const main = read('src/main.js');
  assert.match(main, /setupDailySplit\(\{ onPin: \(\) => startGame\(\) \}\)/);
});

test('openDailyIntent goes straight to the game with no hub step', () => {
  const game = read('src/modes/daily-game.js');
  const intent = game.slice(game.indexOf('export async function openDailyIntent'), game.indexOf('export async function openDailyIntent') + 300);
  assert.match(intent, /if \(intent === 'pin'\) startGame\(\)/);
  assert.match(intent, /await launchDailySketch\(\)/);
  assert.doesNotMatch(game, /daily-hub|gameMode = 'daily-hub'|daily-hub-open/);
});

test('Sketch launcher has a double-tap guard, a loading state, and a visible retry error', () => {
  const split = read('src/modes/daily-split.js');
  assert.match(split, /if \(sketchLoading\) return;/);
  assert.match(split, /'Loading Sketch…'/);
  assert.match(split, /Could not open Sketch: \$\{error\?\.code \|\| error\?\.message \|\| 'unknown error'\}\. Tap to retry\./);
  assert.match(split, /await openDailySketch\(\{ date: localDateKey\(\), targets: await getDrawPool\(\) \}\)/);
});

test('Pin still routes through startGame: new starts, in-progress resumes, complete shows results', () => {
  const game = read('src/modes/daily-game.js');
  const start = game.slice(game.indexOf('export function startGame()'), game.indexOf('export function startGame()') + 600);
  assert.match(start, /if \(state\.daily\.complete && state\.daily\.results\.length === 5\) showResults\(\)/);
  assert.match(start, /else showRound\(\)/);
});

test('returning home refreshes the split played state and streak centrally', () => {
  const split = read('src/modes/daily-split.js');
  assert.match(split, /export function refreshDailySplit\(\)/);
  assert.match(split, /splitEls\.pin\.setAttribute\('aria-label'/);
  const game = read('src/modes/daily-game.js');
  const openNew = game.slice(game.indexOf('export function openNewDaily()'), game.indexOf('export function openNewDaily()') + 400);
  assert.match(openNew, /refreshDailySplit\(\)/);
  assert.match(read('src/main.js'), /refreshDailySplit\(\)/);
});

test('Sketch tile reads today\'s completed session from the date-keyed storage map', () => {
  const previousStorage = globalThis.localStorage;
  const today = localDateKey();
  const yesterday = localDateKey(new Date(new Date().setDate(new Date().getDate() - 1)));
  let value = JSON.stringify({
    [today]: { date: today, completed_at: 'done', total: 4366 },
  });
  globalThis.localStorage = {
    getItem() { return value; },
    setItem(_, next) { value = next; },
  };
  try {
    assert.equal(sketchState(), 'Played · 4,366 pts');
    value = JSON.stringify({
      [today]: { date: today, total: 4366 },
      [yesterday]: { date: yesterday, completedAt: 'done', total: 4000 },
    });
    assert.equal(sketchState(), 'Not played yet');
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test('Sketch tile derives a completed local session total from its rounds', () => {
  const previousStorage = globalThis.localStorage;
  const today = localDateKey();
  let value = JSON.stringify({
    [today]: { date: today, completedAt: 'done', total: 3024, rounds: [628, 735, 775, 886, 552].map((total, slot) => ({ slot, total })) },
  });
  globalThis.localStorage = {
    getItem() { return value; },
    setItem(_, next) { value = next; },
  };
  try {
    assert.equal(sketchState(), 'Played · 3,576 pts');
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test('merging a stale four-round total with five remote rounds derives all five rounds', async () => {
  const previousStorage = globalThis.localStorage;
  const { saveLocalSession } = await import('../src/modes/daily-draw.js');
  const date = '2026-12-06';
  const rounds = [628, 735, 775, 886, 552].map((total, slot) => ({ slot, total }));
  let value = JSON.stringify({ [date]: { date, targetIds: ['a'], rounds: rounds.slice(0, 4), total: 3024 } });
  globalThis.localStorage = {
    getItem() { return value; }, setItem(_, next) { value = next; },
  };
  try {
    const merged = saveLocalSession({ date, targetIds: ['a'], rounds, total: 3576 });
    assert.equal(merged.total, 3576);
    assert.equal(JSON.parse(value)[date].total, 3576);
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});
