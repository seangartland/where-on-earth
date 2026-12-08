import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { dailyIds, resolvePinnedIds } from '../src/daily.js';
import { localDateKey, localYesterday } from '../src/core/format.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}`, import.meta.url), 'utf8'));
const locations = load('locations.json');
const pins = load('daily-pins.json').pins;
const byId = new Map(locations.map((item) => [item.id, item]));

const dateAt = (offset) => new Date(Date.UTC(2026, 9, 1 + offset)).toISOString().slice(0, 10);

test('daily selection is deterministic for a fixed date', () => {
  assert.deepEqual(dailyIds('2027-04-19', locations), dailyIds('2027-04-19', locations));
});

test('Daily key follows the local calendar date', () => {
  const localDate = new Date(2026, 10, 16);
  assert.equal(localDateKey(localDate), '2026-11-16');
  assert.deepEqual(dailyIds(localDateKey(localDate), locations), dailyIds('2026-11-16', locations));
});

test('local yesterday crosses DST boundaries by calendar date', () => {
  const originalZone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    assert.equal(localYesterday(new Date(2026, 2, 9)), '2026-03-08');
    assert.equal(localYesterday(new Date(2026, 10, 2)), '2026-11-01');
  } finally {
    process.env.TZ = originalZone;
  }
});

test('daily selections have five unique ids and countries across a year', () => {
  for (let day = 0; day < 365; day += 11) {
    const ids = dailyIds(dateAt(day), locations);
    assert.equal(ids.length, 5, dateAt(day));
    assert.equal(new Set(ids).size, 5, dateAt(day));
    assert.equal(new Set(ids.map((id) => byId.get(id).country)).size, 5, dateAt(day));
  }
});

test('no id repeats in any 30-day window over three years', () => {
  const window = [];
  for (let day = 0; day < 365 * 3; day++) {
    const date = dateAt(day);
    const ids = dailyIds(date, locations);
    const prior = new Set(window.flat());
    for (const id of ids) assert.equal(prior.has(id), false, `${id} repeats within 30 days on ${date}`);
    window.push(ids);
    if (window.length > 29) window.shift();
  }
});

test('locations in Greenland\'s bounding box are not labeled Denmark', () => {
  const inGreenland = locations.filter((item) => item.lat >= 57 && item.lat <= 84 && item.lng >= -60 && item.lng <= -20);
  assert.ok(inGreenland.length > 0, 'expected at least one Greenland location to check');
  for (const item of inGreenland) assert.notEqual(item.country, 'Denmark', `${item.id} sits in Greenland but is labeled Denmark`);
});

test('territory locations are not labeled with their sovereign state', () => {
  const boxes = [
    ['Puerto Rico', 'United States', 17.8, 18.6, -67.3, -65.2],
    ['French Polynesia', 'France', -28, -7, -155, -134],
    ['New Caledonia', 'France', -22.7, -19.9, 163.9, 167.3],
    ['Gibraltar', 'United Kingdom', 36.05, 36.2, -5.45, -5.3],
    ['Falkland Islands', 'United Kingdom', -52.5, -51, -61.5, -57.5],
  ];
  const bank = JSON.parse(readFileSync(new URL('../assets/locations-bank.json', import.meta.url), 'utf8'));
  for (const [name, sovereign, la0, la1, ln0, ln1] of boxes) {
    const inside = [...locations, ...bank].filter((item) => item.lat >= la0 && item.lat <= la1 && item.lng >= ln0 && item.lng <= ln1);
    assert.ok(inside.some((item) => item.country === name), `expected a ${name} location in its bounding box`);
    for (const item of inside) assert.notEqual(item.country, sovereign, `${item.id} sits in ${name} but is labeled ${sovereign}`);
  }
});

test('usable pins are unchanged and one unusable slot alone is repaired', () => {
  const pinned = pins['2026-10-25'];
  assert.strictEqual(resolvePinnedIds('2026-10-25', pinned, locations), pinned);

  const broken = pinned.slice();
  broken[2] = 'missing-daily-location';
  const repaired = resolvePinnedIds('2026-10-25', broken, locations);
  assert.ok(repaired);
  assert.deepEqual(repaired.filter((_, slot) => slot !== 2), broken.filter((_, slot) => slot !== 2));
  assert.notEqual(repaired[2], broken[2]);
  assert.equal(new Set(repaired).size, repaired.length);
  assert.equal(new Set(repaired.map((id) => byId.get(id).country)).size, repaired.length);
});

test('pin substitution never reads difficulty', () => {
  const entry = (id, country) => {
    const item = { id, country, image: `${id}.jpg`, lat: 0, lng: 0 };
    Object.defineProperty(item, 'difficulty', { get() { throw new Error('difficulty was read'); } });
    return item;
  };
  const pool = ['a', 'b', 'c'].map((id) => entry(id, id.toUpperCase()));
  pool.push(entry('d', 'A'));
  const repaired = resolvePinnedIds('2026-10-25', ['a', 'b', 'missing', 'c'], pool);
  assert.ok(repaired);
  assert.deepEqual(repaired.slice(0, 2), ['a', 'b']);
  assert.deepEqual(repaired.slice(3), ['c']);
  assert.equal(repaired[2], 'd');
  assert.equal(resolvePinnedIds('2026-10-25', ['a', 'b', 'missing', 'c', 'd'], pool), null);
});
