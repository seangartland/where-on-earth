import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { stripPastSketchPoints } from '../src/modes/daily-draw.js';

// Sean, 2026-12-11: "We don't need to show/save sketch gallery from past
// days." No Passport Sketch page, and no past drawing kept on the device.

test('past points go, today and every score field stay', () => {
  const round = { slot: 0, points: [[1, 2], [3, 4]], location: 800, shape: 700, size: 600, total: 715 };
  const sessions = {
    '2026-12-09': { date: '2026-12-09', targetIds: ['a'], rounds: [{ ...round }], total: 715, completedAt: 'x' },
    '2026-12-11': { date: '2026-12-11', targetIds: ['a'], rounds: [{ ...round }], total: 715 },
    '2026-12-12': { date: '2026-12-12', rounds: [{ ...round }] },
  };
  assert.equal(stripPastSketchPoints(sessions, '2026-12-11'), true);
  assert.deepEqual(sessions['2026-12-09'].rounds[0], { ...round, points: [] });
  assert.equal(sessions['2026-12-09'].total, 715);
  assert.equal(sessions['2026-12-09'].completedAt, 'x');
  assert.deepEqual(sessions['2026-12-11'].rounds[0].points, [[1, 2], [3, 4]]);
  assert.deepEqual(sessions['2026-12-12'].rounds[0].points, [[1, 2], [3, 4]]);
  assert.equal(stripPastSketchPoints(sessions, '2026-12-11'), false);
});

test('local storage strips on read and on save', () => {
  const source = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  assert.match(source, /if \(stripPastSketchPoints\(sessions\)\) localStorage\.setItem/);
  assert.equal(source.match(/stripPastSketchPoints\(sessions\)/g).length, 2);
  assert.doesNotMatch(source, /draw\/sessions/);
});

test('Passport has no Sketch page, edge, or gallery module, and the cover stays fixed', () => {
  const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
  assert.doesNotMatch(passport, /daily-sketch-gallery|data-pp-page="sketch"|data-pp-open="sketch"|edge-sketch/);
  assert.equal(existsSync(new URL('../src/meta/daily-sketch-gallery.js', import.meta.url)), false);
  const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.sketch-gallery/);
  assert.match(css, /\.pp-cover \{[^}]*overflow: hidden/);
  assert.equal(passport.match(/data-pp-open=/g).length, 4);
});
