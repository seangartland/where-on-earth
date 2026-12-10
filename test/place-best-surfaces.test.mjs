import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { placeBestLine } from '../src/game/place-best.js';

test('shared formatter keeps Sketch components on their raw 0-1000 scale and identifies a new best', () => {
  assert.equal(
    placeBestLine({ game: 'sketch', total: 812, location: 901, shape: 733, size: 801 }, { newBest: true }),
    'New best · Best 812 · Location 901 · Shape 733 · Size 801',
  );
});

test('shared formatter gives Pin score and distance the matching factual line', () => {
  assert.equal(placeBestLine({ game: 'pin', total: 934, distanceKm: 12.4 }), 'Best 934 · 12.4 km');
});

test('the repeat-round and extent postcard surfaces use the shared formatter and payload fields', () => {
  const draw = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  const daily = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
  assert.match(draw, /placeBestLine\(best, \{ newBest: dailySession\?\.isNewBest/);
  assert.match(daily, /bestFor: \(targetId\) => session\.bests\?\.\[targetId\]/);
  assert.match(daily, /isNewBest: \(targetId\) => \(session\.newBestTargets \|\| \[\]\)\.includes/);
  assert.match(passport, /placeBestLine\(entry\.sketchBest\)/);
});
