import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const html = read('index.html');
const round = read('src/game/round.js');
const reveal = read('src/globe/reveal.js');
const daily = read('src/modes/daily-game.js');

test('Pin reveal has an explicit advance control with settling feedback', () => {
  assert.match(html, /id="reveal-advance"[^>]*>Revealing/);
  assert.match(round, /revealAdvance\.textContent = 'Settling reveal…'/);
  assert.match(reveal, /revealAdvance\.textContent = 'Continue'/);
  assert.match(round, /gameEls\.revealAdvance\.addEventListener\('click'/);
});

test('Pin completion exposes one merged review control and share, and postcards via the round chips', () => {
  assert.doesNotMatch(html, /id="results-postcards"/, 'the Postcards pill is gone');
  assert.match(html, /id="results-review"[^>]*>Review rounds on the globe/);
  assert.match(html, /id="share-button"[^>]*>Share result/);
  assert.doesNotMatch(daily, /friends-today-link|results-globe/, 'the duplicate review controls are merged');
  assert.match(daily, /gameEls\.resultsReview\.addEventListener\('click', \(\) => enterReview\(\)\)/);
  assert.match(daily, /showPostcardSummary\(postcardSummaryOutcomes\(\), showResults, 'Back to results'/);
});

test('completion controls wire in the minimal-DOM harness', () => {
  const button = () => ({
    listeners: {},
    append() {}, replaceChildren() {}, setAttribute() {},
    addEventListener(type, listener) { this.listeners[type] = listener; }, remove() {},
  });
  const play = button();
  const share = button();
  const review = button();
  const gameEls = { play, share, resultsReview: review };
  const start = daily.indexOf('export function initDailyGame(main) {');
  const end = daily.indexOf('\n}\n\n// The next-game line', start) + 2;
  const source = daily.slice(start, end).replace('export function', 'function');
  const calls = [];
  const init = new Function('gameEls', 'startGame', 'shareResult', 'shareText', 'enterReview', `${source}; return initDailyGame;`)(
    gameEls,
    () => calls.push('start'), () => calls.push('share'), () => 'shared text', () => calls.push('review'),
  );
  init({});
  share.listeners.click();
  review.listeners.click();
  assert.deepEqual(calls, ['share', 'review']);
});
