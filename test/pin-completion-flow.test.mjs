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

test('Pin completion exposes postcard, review, and share controls directly', () => {
  assert.match(html, /id="results-postcards"[^>]*>Postcards/);
  assert.match(html, /id="results-review"[^>]*>Review rounds/);
  assert.match(html, /id="share-button"[^>]*>Share result/);
  assert.match(daily, /resultsPostcards\.addEventListener\('click'/);
  assert.match(daily, /resultsReview\.addEventListener\('click', \(\) => enterReview\(\)\)/);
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
  const postcards = button();
  const review = button();
  const gameEls = { play, share, resultsPostcards: postcards, resultsReview: review };
  const start = daily.indexOf('export function initDailyGame(main) {');
  const end = daily.indexOf('\n}\n\n// The next-game panel', start) + 2;
  const source = daily.slice(start, end).replace('export function', 'function');
  const calls = [];
  const init = new Function('gameEls', 'startGame', 'shareResult', 'shareText', 'showPostcardSummary', 'postcardSummaryOutcomes', 'showResults', 'enterReview', `${source}; return initDailyGame;`)(
    gameEls,
    () => calls.push('start'), () => calls.push('share'), () => 'shared text',
    (...args) => calls.push(['postcards', ...args]), () => ['earned'], () => calls.push('results'), () => calls.push('review'),
  );
  init({});
  share.listeners.click();
  postcards.listeners.click();
  review.listeners.click();
  assert.deepEqual(calls.slice(0, 2), ['share', ['postcards', ['earned'], calls[1][2], 'Back to results', 'Today’s postcard summary.']]);
  assert.equal(calls.at(-1), 'review');
});
