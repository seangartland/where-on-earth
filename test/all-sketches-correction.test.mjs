import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CONTRAST_CROSSOVER, contrastTextColor, relativeLuminance, SEAL_DISCS } from '../src/account/avatar.js';
import { facingPathData } from '../src/game/draw-projection.js';
import { solveDrawingsRevealPlan } from '../src/game/draw-reveal-framing.js';
import { lonLatToGlobeVector } from '../src/game/draw-geometry.js';
import { migrateSealIdentity, stableSealDisc } from '../account-worker/src/progression.js';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('every draw-mode getElementById target exists in index.html', () => {
  const mode = source('../src/modes/draw-mode.js');
  const page = source('../index.html');
  const ids = [...mode.matchAll(/getElementById\('([^']+)'\)/g)].map((match) => match[1]);
  for (const id of ids) assert.match(page, new RegExp(`id=["']${id}["']`), id);
});

test('far-side points split paths and an entirely hidden drawing paints nothing', () => {
  const points = [{ x: 1, y: 1, facing: true }, { x: 2, y: 2, facing: false }, { x: 3, y: 3, facing: true }];
  assert.equal(facingPathData(points, (point) => point), 'M1,1 M3,3');
  assert.equal(facingPathData(points.map((point) => ({ ...point, facing: false })), (point) => point), '');
});

test('N-cap framing fits nearby drawings and stays truth-centred when all cannot fit', () => {
  const target = { silhouette: [[0, 0], [2, 0], [2, 2], [0, 2]] };
  const near = [[3, 0], [4, 0], [4, 1]].map(lonLatToGlobeVector);
  const far = [[179, 0], [178, 1], [179, 2]].map(lonLatToGlobeVector);
  assert.equal(solveDrawingsRevealPlan(target, [near]).kind, 'fit-all');
  const plan = solveDrawingsRevealPlan(target, [near, far]);
  assert.equal(plan.kind, 'truth-centered');
  assert.deepEqual(plan.cap.center, plan.targetCap.center);
});

test('seal migration covers non-default disc, legacy ink, never-picked, and later explicit navy', () => {
  assert.equal(migrateSealIdentity('a', { v: 2, disc: 'forest' }, 'ink-red').disc, 'forest');
  assert.equal(migrateSealIdentity('b', { v: 2, disc: 'navy' }, 'ink-violet').disc, 'violet');
  assert.equal(migrateSealIdentity('c', { v: 2, disc: 'navy' }, 'ink-pink').disc, stableSealDisc('c'));
  assert.equal(migrateSealIdentity('d', { v: 2, disc: 'navy', discChosen: true }, 'ink-red').disc, 'navy');
  assert.equal(stableSealDisc('stable'), stableSealDisc('stable'));
  assert.notEqual(stableSealDisc('stable'), stableSealDisc('different'));
});

test('contrast text flips on the two sides of the real luminance crossover', () => {
  assert.ok(CONTRAST_CROSSOVER > 0.17 && CONTRAST_CROSSOVER < 0.18);
  assert.equal(contrastTextColor('#747474'), '#ffffff');
  assert.equal(contrastTextColor('#767676'), '#000000');
  assert.ok(relativeLuminance('#747474') < CONTRAST_CROSSOVER);
  assert.ok(relativeLuminance('#767676') > CONTRAST_CROSSOVER);
});

test('identity and async structures use one disc palette and cancellation guards', () => {
  assert.ok(Object.keys(SEAL_DISCS).length >= 10);
  const customizer = source('../src/account/sheet.js');
  const friends = source('../src/modes/daily-draw-friends.js');
  const mode = source('../src/modes/draw-mode.js');
  assert.doesNotMatch(customizer, />Ink<|IDENTITY_CATALOG\.Outline|data-kind="Outline"/);
  assert.match(friends, /destroyed \|\| mine !== generation/);
  assert.match(friends, /destroyed = true; generation\+\+/);
  assert.match(mode, /generation !== roundFriendsGeneration/);
  assert.match(mode, /renderStoredDrawPaths\(drawings\)/);
});
