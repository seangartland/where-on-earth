import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };
const { passportPackSections } = await import('../src/meta/passport-packs.js');
const cities = JSON.parse(readFileSync(new URL('../assets/locations.json', import.meta.url)));

const source = readFileSync(new URL('../src/meta/passport-store.js', import.meta.url), 'utf8');
const passportSource = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end)).replaceAll('export ', '');
const dailyCap = source.slice(source.indexOf('const DAILY_POSTCARD_CAP'), source.indexOf('let globe;'));
const logic = `${dailyCap}\n${extract('export function readPassport()', '// Non-earning modes')}\n${extract('export function recordVisit', 'export function awardSketchPostcards')}`;

const PASSPORT_KEY = 'passport-test';
const EARN_NEAR = 1;
const EARN_BULLSEYE = 2;
const EARN_PINPOINT = 3;
const saved = new Map();
const state = { passport: { visits: {}, order: [], meta: {} } };
const readJSON = (key) => saved.has(key) ? structuredClone(saved.get(key)) : null;
const writeJSON = (key, value) => saved.set(key, structuredClone(value));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const earnForKm = (km) => km < 1 ? 3 : km < 50 ? 2 : km < 150 ? 1 : 0;
const localDateKey = () => '2026-10-23';
const build = new Function('state', 'readJSON', 'writeJSON', 'clamp', 'earnForKm', 'localDateKey',
  'PASSPORT_KEY', 'PASSPORT_ORDER_LIMIT', 'EARN_NEAR', 'EARN_BULLSEYE', 'EARN_PINPOINT',
  `let passportDirty = false; ${logic}; return { readPassport, recordVisit };`);
const { readPassport, recordVisit } = build(state, readJSON, writeJSON, clamp, earnForKm, localDateKey,
  PASSPORT_KEY, 240, EARN_NEAR, EARN_BULLSEYE, EARN_PINPOINT);

test('non-earning visits leave Passport state untouched', () => {
  state.passport = {
    visits: { existing: 700 },
    order: ['existing'],
    meta: { existing: { b: 700, d: 80, e: EARN_NEAR, ea: 123 } },
  };
  const before = JSON.stringify(state.passport);
  assert.equal(recordVisit('practice', 4, 0.6, false), 0);
  assert.equal(JSON.stringify(state.passport), before);
  assert.equal(saved.size, 0);
});

test('earning visits keep score, distance, tier, and first-earned behavior', () => {
  assert.equal(recordVisit('place', 900, 120.4, true), EARN_NEAR);
  const firstEarned = state.passport.meta.place.ea;
  assert.equal(state.passport.meta.place.b, 900);
  assert.equal(state.passport.meta.place.d, 120);
  assert.equal(state.passport.meta.place.e, EARN_NEAR);
  assert.ok(Number.isFinite(firstEarned));

  assert.equal(recordVisit('place', 800, 40.4, true), EARN_BULLSEYE);
  assert.equal(state.passport.meta.place.b, 900);
  assert.equal(state.passport.meta.place.d, 40);
  assert.equal(state.passport.meta.place.e, EARN_BULLSEYE);
  assert.equal(state.passport.meta.place.ea, firstEarned);
});

test('non-earning revisit preserves an earned entry and its order position', () => {
  state.passport.order.unshift('other');
  state.passport.visits.other = 500;
  state.passport.meta.other = { b: 500 };
  const before = JSON.stringify(state.passport);
  assert.equal(recordVisit('place', 1000, 0, false), 0);
  assert.equal(JSON.stringify(state.passport), before);
});

test('the five-postcard daily cap is shared by Pin and Sketch earnings', () => {
  state.passport = { visits: {}, order: [], meta: {} };
  for (let index = 0; index < 5; index += 1) {
    assert.equal(recordVisit(`pin-${index}`, 900, 120, true, '2026-10-24'), EARN_NEAR);
  }
  assert.equal(recordVisit('sketch-extent', 900, 120, true, '2026-10-24'), 0);
  assert.equal(recordVisit('sketch-next-day', 900, 120, true, '2026-10-25'), EARN_NEAR);
});

test('a signed-out Daily award survives reload and is included by the Passport count reader', () => {
  // This follows the Pin Daily writer: no account session is present, so the
  // passport local-storage document is the only durable source of truth.
  saved.clear();
  state.passport = { visits: {}, order: [], meta: {} };
  const date = '2026-12-19';
  const emptyPassport = passportPackSections(cities, [], {}, {});
  const packed = emptyPassport.sections[0].items[0];
  const packedIds = new Set(emptyPassport.sections.flatMap((section) => section.items.map((item) => item.id)));
  const other = cities.find((item) => !packedIds.has(item.id));
  assert.ok(other, 'a calendar-pool card outside the two packs exists');
  assert.equal(recordVisit(packed.id, 900, 120, true, date), EARN_NEAR);
  assert.equal(recordVisit(other.id, 900, 120, true, date), EARN_NEAR);

  // Simulate the next page load: Passport reads the saved local document.
  state.passport = readPassport();
  const view = passportPackSections(
    cities,
    [],
    state.passport.visits,
    state.passport.meta,
  );
  assert.equal(view.sections.reduce((sum, section) => sum + section.collected, 0), 1,
    'the packed Daily card remains in its pack');
  assert.deepEqual(view.everythingElse.map((item) => item.id), [other.id],
    'the non-pack Daily card remains visible in Other Postcards');
  assert.equal(view.collected, 2,
    'the Passport headline count includes both signed-out Daily awards');
});

test('hidden Passport chunks retain the display fix', () => {
  // The rule lives in the stylesheet since the styling cleanup moved the
  // injected passport sheets into src/styles/game.css.
  const styles = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
  assert.match(styles, /\.pp-chunk\[hidden\] \{ display: none; \}/);
});
