import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Difficulty was retired on 2026-10-29; Sean confirmed on 2026-12-22 that the
// frozen v2 difficulty rule in validate-landmarks.mjs is stale. These tests
// pin the relaxed rule and check every other rule still fires.

const { validateBank, APPROVED_AREAS } = await import('../scripts/validate-landmarks.mjs');

const IMG = 'https://upload.wikimedia.org/x.jpg';
const landmark = (id, extra = {}) => ({ id, kind: 'landmark', continent: 'Europe', lat: 45, lng: 10, image: IMG, ...extra });
const V2 = 'p.85·fb183·K0·iso295 → 9.5 → 4';
const NONE = new Map();

test('playable landmark with no difficultyWhy passes', () => {
  const { failures } = validateBank([landmark('a')], {}, NONE);
  assert.deepEqual(failures, []);
});

test('playable landmark with a non-v2 difficultyWhy passes (manual add and spike-check suffix)', () => {
  const items = [
    landmark('manual', { difficulty: 5, difficultyWhy: 'manual add 2026-11-07; median 756 views/day' }),
    landmark('spike', { difficulty: 4, difficultyWhy: `${V2} · median rescore 10.1 → 4 (spike check)` }),
  ];
  assert.deepEqual(validateBank(items, {}, NONE).failures, []);
});

test('v2 difficultyWhy that matches its difficulty passes', () => {
  assert.deepEqual(validateBank([landmark('a', { difficulty: 4, difficultyWhy: V2 })], {}, NONE).failures, []);
});

test('v2 difficultyWhy that contradicts its difficulty still fails', () => {
  const { failures } = validateBank([landmark('a', { difficulty: 7, difficultyWhy: V2 })], {}, NONE);
  assert.deepEqual(failures, ['difficulty 7 does not match difficultyWhy: a']);
});

test('other rules still fire', () => {
  const items = [
    landmark('dup'),
    landmark('dup'),
    landmark('nokind', { kind: undefined }),
    landmark('nocont', { continent: '' }),
    { id: 'range', kind: 'extent', continent: 'Asia', lat: 30, lng: 80, image: IMG, extentType: 'line' },
    { id: 'gobi', kind: 'area', continent: 'Asia', lat: 43, lng: 105, image: IMG, extentKm: 340 },
  ];
  const extents = { range: { type: 'polygon' }, stray: { type: 'polygon' } };
  const approved = new Map([['copper-canyon', 30]]);
  const { failures } = validateBank(items, extents, approved);
  assert.deepEqual(failures, [
    'duplicate id: dup',
    'missing or unknown kind: nokind (undefined)',
    'missing continent: nocont',
    'missing or mismatched extent geometry: range',
    'orphan extent geometry: stray',
    'approved area missing or wrong extent: copper-canyon (undefined)',
    'unexpected admitted area: gobi (340)',
  ]);
});

test('an extent with an extent:<id> Draw/Sketch target is not an orphan (eligible or not)', () => {
  const extents = { 'sketch-live': { type: 'polygon' }, 'sketch-dormant': { type: 'polygon' } };
  const targets = new Set(['extent:sketch-live', 'extent:sketch-dormant']);
  assert.deepEqual(validateBank([], extents, NONE, targets).failures, []);
});

test('an extent id in neither the bank nor the draw targets still fails as an orphan', () => {
  const extents = { 'sketch-live': { type: 'polygon' }, stray: { type: 'polygon' } };
  const targets = new Set(['extent:sketch-live', 'country:stray']);
  assert.deepEqual(validateBank([], extents, NONE, targets).failures, ['orphan extent geometry: stray']);
  assert.deepEqual(validateBank([], { stray: { type: 'polygon' } }, NONE).failures, ['orphan extent geometry: stray']);
});

test('APPROVED_AREAS: gobi (340) is approved, copper-canyon is not', () => {
  assert.equal(APPROVED_AREAS.get('gobi'), 340);
  assert.equal(APPROVED_AREAS.has('copper-canyon'), false);
});

test('the 14 mountain ranges are polygon extents in the bank', () => {
  const bank = JSON.parse(readFileSync(new URL('../assets/locations-bank.json', import.meta.url), 'utf8'));
  const ranges = 'himalayas andes alps rocky-mountains appalachian-mountains hindu-kush karakoram carpathian-mountains ural-mountains pyrenees atlas-mountains caucasus-mountains zagros-mountains great-dividing-range'.split(' ');
  for (const id of ranges) assert.equal(bank.find((x) => x.id === id)?.extentType, 'polygon', id);
});

test('real bank validates clean: zero failures', () => {
  const load = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}`, import.meta.url), 'utf8'));
  const drawTargetIds = new Set(load('draw-targets.json').targets.map((t) => t.id));
  const { failures } = validateBank(load('locations-bank.json'), load('extents.json'), APPROVED_AREAS, drawTargetIds);
  assert.deepEqual(failures, []);
});
