import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { localDateKey, localYesterday } from '../src/core/format.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}`, import.meta.url), 'utf8'));
const locations = load('locations.json');


test('Daily key follows the local calendar date', () => {
  const localDate = new Date(2026, 10, 16);
  assert.equal(localDateKey(localDate), '2026-11-16');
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

