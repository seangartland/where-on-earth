import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/modes/daily-streak.js', import.meta.url), 'utf8');
const start = source.indexOf('export function finishStreakForDate');
const end = source.indexOf('\n}\n', start) + 2;
const finishStreakForDate = new Function('readJSON', 'writeJSON', 'localYesterday', 'STREAK_KEY',
  `${source.slice(start, end).replace('export ', '')}; return finishStreakForDate;`);

test('Pin and Sketch completion share one once-per-day streak update', () => {
  let streak = { last: '2026-12-04', count: 12 };
  const finish = finishStreakForDate(
    () => streak,
    (_key, value) => { streak = value; },
    (date) => new Date(date.getTime() - 86400000).toISOString().slice(0, 10),
    'streak-test',
  );
  assert.equal(finish('2026-12-05'), 13); // Sketch completes first.
  assert.equal(finish('2026-12-05'), 13); // Pin later that day does not add another day.
  assert.deepEqual(streak, { last: '2026-12-05', count: 13 });
});

test('only Sketch completion invokes the shared streak update', () => {
  const draw = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  const onResults = draw.slice(draw.indexOf('onResults: async'), draw.indexOf('shareText:', draw.indexOf('onResults: async')));
  assert.match(onResults, /finishStreakForDate\(date\)/);
  assert.doesNotMatch(draw.slice(0, draw.indexOf('onResults: async')), /finishStreakForDate\(/);
});
