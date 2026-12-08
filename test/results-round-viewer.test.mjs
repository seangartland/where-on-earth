// The post-game round viewer on the Daily Sketch results screen. draw-mode.js
// cannot load under node (it imports three via the browser import map), so
// these read the real source, like draw-mode.test.mjs; the browser harness
// scripts/capture-results-viewer.mjs proves the flow end to end with a POST
// count.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const modeSource = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
const dailySource = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');

function body(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `${signature} not found`);
  let depth = 0;
  for (let index = source.indexOf(') {', start) + 2; index < source.length; index++) {
    if (source[index] === '{') depth++;
    if (source[index] === '}' && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`${signature} is unterminated`);
}

const SIDE_EFFECTS = /onRound|onResults|saveDailyDrawSession|finishStreak|awardSketchPostcards|safeSetItem|completionNotified|sketch-progression-award/;

test('Daily results rows are buttons carrying their slot; practice rows stay plain', () => {
  const row = body(modeSource, 'function resultRow(');
  assert.match(row, /<button type="button" class="draw-result-round" data-slot="\$\{slot\}">/);
  assert.match(row, /: `<li><span>\$\{name\}<\/span><strong>\$\{total\}<\/strong><\/li>`/);
  assert.match(body(modeSource, 'function showResults('), /renderResultRows\(orderedResults\(\), Boolean\(dailySession\)\)/);
  // A friend's swapped-in totals are their rounds, not the player's: plain.
  assert.match(body(modeSource, 'function renderTotalsSummary('), /renderResultRows\(rounds, Boolean\(dailySession && sessionLike\.own\)\)/);
  assert.match(body(modeSource, 'function mountTotalsFriends('), /const ownSession = \{ own: true,/);
});

test('tapping a results row opens the viewer for that slot', () => {
  const init = body(modeSource, 'export function initDrawMode(');
  assert.match(init, /ui\.resultList\.addEventListener\('click', \(event\) => \{\s*const row = event\.target\.closest\('\.draw-result-round'\);\s*if \(row\) openRoundViewer\(Number\(row\.dataset\.slot\)\);/);
  assert.match(init, /ui\.next\.addEventListener\('click', \(\) => \(viewingSlot === null \? nextRound\(\) : closeRoundViewer\(\)\)\)/);
});

test('the viewer paints the stored round through the shared drawing, score, and chip functions', () => {
  const open = body(modeSource, 'function openRoundViewer(');
  assert.match(open, /results\.find\(\(result\) => Number\(result\.slot\) === slot\)/);
  assert.match(open, /renderRoundScores\(entry\.score\)/);
  assert.match(open, /renderRoundDrawing\(entry\.target, entry\.points\)/);
  assert.match(open, /mountRoundFriends\(entry\)/);
  assert.match(open, /ui\.next\.textContent = 'Back to results'/);
  // One chip mount for the live reveal and the viewer, never a fork.
  assert.equal(modeSource.match(/mountDrawFriendChips\(/g).length, 1);
  assert.match(body(modeSource, 'function reveal('), /mountRoundFriends\(entry\)/);
});

test('opening and closing the viewer fire no save, streak, XP, or postcard side effect', () => {
  assert.doesNotMatch(body(modeSource, 'function openRoundViewer('), SIDE_EFFECTS);
  assert.doesNotMatch(body(modeSource, 'function closeRoundViewer('), SIDE_EFFECTS);
  assert.doesNotMatch(body(modeSource, 'function mountRoundFriends('), SIDE_EFFECTS);
  assert.doesNotMatch(body(modeSource, 'function renderRoundDrawing('), SIDE_EFFECTS);
  // Back returns to the results already on screen; it does not re-run showResults.
  assert.doesNotMatch(body(modeSource, 'function closeRoundViewer('), /showResults|nextRound/);
});

test('round friends use the played slot, not the results count', () => {
  const mount = body(modeSource, 'function mountRoundFriends(');
  assert.match(mount, /const slot = Number\(entry\.slot\);/);
  assert.doesNotMatch(mount, /results\.length/);
  assert.match(body(modeSource, 'function reveal('), /const entry = \{ target, score, slot: round - 1, points: stroke\.vectors\.map\(globeVectorToLonLat\) \};/);
});

test('Daily results entries carry each stored round\'s points to the viewer', () => {
  assert.match(dailySource, /\.map\(\(round\) => \(\{ target: selected\[round\.slot\], score: round\.score \|\| round, slot: round\.slot, points: round\.points \|\| \[\] \}\)\)/);
});

test('a stored or friend drawing follows the camera and is not overwritten by the live stroke', () => {
  const refresh = body(interactionSource, 'export function refreshDrawPreview(');
  assert.ok(refresh.indexOf('storedVectors') < refresh.indexOf('completed'), 'stored drawing must take precedence over the live stroke');
  assert.match(refresh, /if \(storedVectors && state\.gameMode === 'draw-reveal'\)/);
  assert.match(body(interactionSource, 'export function renderStoredDrawPath('), /storedVectors = vectors\.length \? vectors : null;/);
  assert.match(body(interactionSource, 'function clear('), /storedVectors = null;/);
  assert.match(body(interactionSource, 'export function endDrawInteraction('), /storedVectors = null;/);
  // The viewer starts from a clean overlay so a previous live stroke never shows.
  assert.match(body(interactionSource, 'export function beginDrawReview('), /clear\(\);[\s\S]*ui\.controls\.hidden = true; ui\.message\.hidden = true;/);
});
