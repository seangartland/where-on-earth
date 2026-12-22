import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { blankDaily, fetchCanonicalPinIds, settlePinDay } from '../src/modes/pin-canonical.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const locations = JSON.parse(read('assets/locations.json'));
const playable = locations.filter((item) => item.image && !item.image.includes('No_image_available') && !item.kind && item.category !== 'landmark').slice(0, 12);
const dealt = playable.slice(0, 5).map((item) => item.id);

test('Pin has no client-side dealer, pins file, or pin-recording step left', () => {
  const daily = read('src/daily.js');
  assert.doesNotMatch(daily, /dailyIds|resolvePinnedIds|picksForDay|dailyQueue|hashSeed|randomFrom/);
  const game = read('src/modes/daily-game.js');
  assert.doesNotMatch(game, /dailyIds|resolvePinnedIds|dailyPins|dailyGame\(/);
  assert.match(game, /fetchCanonicalPinIds\(date\)/);
  assert.equal(existsSync(new URL('../assets/daily-pins.json', import.meta.url)), false);
  assert.equal(existsSync(new URL('../scripts/pin-daily.mjs', import.meta.url)), false);
  assert.equal(existsSync(new URL('../scripts/lib/deployed-daily.mjs', import.meta.url)), false);
  assert.doesNotMatch(read('deploy.sh'), /pin-daily|daily-pins/);
  assert.doesNotMatch(read('src/globe/surface.js'), /daily-pins|pinsP/);
  assert.doesNotMatch(read('src/main.js'), /pinsP|dailyPins/);
  assert.doesNotMatch(read('account-worker/src/daily.js'), /PINNED_IDS|manifestIds/);
});

test('the client reads the dealt day from the public canonical route and nothing else', async () => {
  const calls = [];
  const api = async (path, options) => { calls.push([path, options]); return { date: '2026-12-30', locationIds: dealt }; };
  assert.deepEqual(await fetchCanonicalPinIds('2026-12-30', api), dealt);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], '/v1/daily/pin/canonical?date=2026-12-30');
  assert.equal(calls[0][1].token, undefined, 'guests read the same row, no session token');
});

test('the client returns exactly what the server dealt, whatever the local pool order', async () => {
  const shuffled = [...dealt].reverse();
  assert.deepEqual(await fetchCanonicalPinIds('2026-12-30', async () => ({ locationIds: shuffled })), shuffled);
});

test('a malformed or short deal is refused, a 404 is a clean null, one transient failure retries once', async () => {
  assert.equal(await fetchCanonicalPinIds('d', async () => ({ locationIds: dealt.slice(0, 4) })), null);
  assert.equal(await fetchCanonicalPinIds('d', async () => ({ locationIds: [1, 2, 3, 4, 5] })), null);
  assert.equal(await fetchCanonicalPinIds('d', async () => { throw Object.assign(new Error('gone'), { status: 404 }); }), null);
  let tries = 0;
  const flaky = async () => { tries += 1; if (tries === 1) throw new Error('network'); return { locationIds: dealt }; };
  assert.deepEqual(await fetchCanonicalPinIds('d', flaky), dealt);
  assert.equal(tries, 2);
  await assert.rejects(fetchCanonicalPinIds('d', async () => { throw new Error('down'); }));
});

test('a saved game on the dealt ids keeps its rounds', () => {
  const saved = { ...blankDaily('2026-12-30', dealt), round: 2, results: [{ score: 900 }, { score: 800 }] };
  const settled = settlePinDay(saved, '2026-12-30', dealt, locations);
  assert.equal(settled, saved);
  assert.equal(settled.round, 2);
  assert.equal(settled.results.length, 2);
});

test('a saved game on other ids is discarded for the dealt five, never adopted', () => {
  const other = playable.slice(5, 10).map((item) => item.id);
  const saved = { ...blankDaily('2026-12-30', other), round: 4, results: [1, 2, 3, 4].map((score) => ({ score })), complete: true };
  const settled = settlePinDay(saved, '2026-12-30', dealt, locations);
  assert.deepEqual(settled.ids, dealt);
  assert.equal(settled.results.length, 0);
  assert.equal(settled.complete, false);
});

test('a dealt day does not move when the client pool changes: ids stay, a missing id is named not replaced', () => {
  const smaller = locations.filter((item) => item.id !== dealt[2]);
  const settled = settlePinDay(blankDaily('2026-12-30'), '2026-12-30', dealt, smaller);
  assert.deepEqual(settled.ids, []);
  assert.match(settled.unavailable, new RegExp(`Pin target is unavailable: ${dealt[2]}$`));
  // The same dealt ids against the full pool still settle to the identical five.
  assert.deepEqual(settlePinDay(blankDaily('2026-12-30'), '2026-12-30', dealt, locations).ids, dealt);
  // A re-ordered or grown pool changes nothing either.
  const reordered = [...locations].reverse();
  assert.deepEqual(settlePinDay(blankDaily('2026-12-30'), '2026-12-30', dealt, reordered).ids, dealt);
});

test('with no dealt row: a game already saved stays playable, otherwise nothing is dealt locally', () => {
  const saved = blankDaily('2026-12-30', dealt);
  assert.equal(settlePinDay(saved, '2026-12-30', null, locations, true), saved);
  const none = settlePinDay(blankDaily('2026-12-30'), '2026-12-30', null, locations, true);
  assert.deepEqual(none.ids, []);
  assert.match(none.unavailable, /unavailable right now/);
  assert.match(settlePinDay(blankDaily('2026-12-30'), '2026-12-30', null, locations, false).unavailable, /no game for this date/);
});

test('startGame waits for the dealt day instead of dealing', () => {
  const game = read('src/modes/daily-game.js');
  const start = game.slice(game.indexOf('export function startGame()'), game.indexOf('export function startGame()') + 700);
  assert.match(start, /if \(dailyPending\(\)\) return;/);
  assert.match(game, /dailyReady\.then\(\(\) => \{ if \(state\.daily\.ids\.length === 5\) startGame\(\); \}\)/);
});
