import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function between(source, startHeader, endHeader) {
  const start = source.indexOf(startHeader);
  assert.notEqual(start, -1, `${startHeader} exists`);
  const end = source.indexOf(endHeader, start);
  assert.notEqual(end, -1, `${endHeader} follows ${startHeader}`);
  return source.slice(start, end);
}

const game = read('src/modes/daily-game.js');

// The stored Daily result carries both numbers: score is the round score
// (scoreGuess), base is the raw curve kept for internal readers. The results
// surfaces must show score, so a San Diego round reads 1000 everywhere.
test('the postcard summary card shows the round score, not the internal base', () => {
  const card = between(game, 'export function postcardSummaryCard', 'export function shareScore');
  assert.match(card, /const scoreValue = result\.score;/);
  assert.doesNotMatch(card, /result\.base/);
});

test('the results rows show the round score, not the internal base', () => {
  const results = between(game, 'export function showResults', 'async function syncTravelerXp');
  assert.match(results, /const roundScore = result\.score;/);
  assert.match(results, /points\.textContent = roundScore\.toLocaleString\(\);/);
  assert.doesNotMatch(results, /result\.base/);
});
