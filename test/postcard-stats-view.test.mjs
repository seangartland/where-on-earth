import assert from 'node:assert/strict';
import test from 'node:test';
import { faceLine, shortDate, tierRows, validStats } from '../src/meta/postcard-stats-view.mjs';

const stats = { percent: '12%', tiers: { pinpoint: '<1%', bullseye: '4%', near: '8%' } };

test('short date reads like Mar 4 with a two-digit year', () => {
  assert.equal(shortDate(new Date(2026, 2, 4, 12)), "Mar 4 '26");
  assert.equal(shortDate(new Date(2009, 11, 31, 12)), "Dec 31 '09");
  assert.equal(shortDate(undefined), '');
  assert.equal(shortDate('nope'), '');
});

test('face line shows percent and short date; percent alone without a date', () => {
  assert.equal(faceLine(stats, new Date(2026, 2, 4, 12).getTime()), "12% · Mar 4 '26");
  assert.equal(faceLine(stats, undefined), '12%');
  assert.equal(faceLine({ ...stats, percent: '<1%' }, undefined), '<1%');
});

test('no percentages when the server sent nothing for the card (under the floor)', () => {
  assert.equal(faceLine(undefined, 1), null);
  assert.equal(faceLine(null, 1), null);
  assert.equal(tierRows(undefined), null);
  assert.equal(validStats({ percent: '12%' }), false);
  assert.equal(validStats({ percent: '12 earned', tiers: stats.tiers }), false);
});

test('detail view lists the three game tiers in order', () => {
  assert.deepEqual(tierRows(stats), [['Pinpoint', '<1%'], ['Bullseye', '4%'], ['Postcard', '8%']]);
});
