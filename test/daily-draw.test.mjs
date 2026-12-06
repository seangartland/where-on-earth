import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyDrawIds, dailyDrawTargets, DRAW_SEED_VERSION, sketchShareText } from '../src/modes/daily-draw.js';

const dateAt = (offset) => new Date(Date.UTC(2026, 9, 1 + offset)).toISOString().slice(0, 10);
const pool = Array.from({ length: 220 }, (_, index) => ({
  id: `country:${index}`,
  source: 'country',
  eligible: true,
})).concat(Array.from({ length: 60 }, (_, index) => ({
  id: `state:US-${index}`,
  source: 'state',
  eligible: true,
})));

test('Sketch seeding is deterministic for its date and seed version', () => {
  assert.deepEqual(dailyDrawIds('2027-04-19', pool, DRAW_SEED_VERSION), dailyDrawIds('2027-04-19', pool, DRAW_SEED_VERSION));
});

test('Sketch targets do not repeat in a trailing 29-day window', () => {
  const history = [];
  for (let day = 0; day < 365; day++) {
    const ids = dailyDrawIds(dateAt(day), pool);
    const prior = new Set(history.flat());
    ids.forEach((id) => assert.equal(prior.has(id), false, `${id} repeated on ${dateAt(day)}`));
    history.push(ids);
    if (history.length > 29) history.shift();
  }
});

test('Sketch has at most one US state in each session', () => {
  for (let day = 0; day < 365; day++) {
    assert.ok(dailyDrawTargets(dateAt(day), pool).filter((target) => target.source === 'state').length <= 1);
  }
});

test('Sketch share text has the Sketch line, date, five scores, and total', () => {
  assert.equal(sketchShareText({ date: '2026-12-06', rounds: [100, 200, 300, 400, 500] }),
    'where-on.earth/sketch ✍️\n2026-12-06\n100 · 200 · 300 · 400 · 500\n1,500 / 5,000');
});
