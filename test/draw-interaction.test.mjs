import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { firstSelfIntersection, repairLargestFace, resampleStroke } from '../src/game/draw-stroke.js';

test('stroke resampling limits spherical segment spacing to about 25 km', () => {
  const a = [1, 0, 0]; const b = [Math.cos(0.1), 0, Math.sin(0.1)];
  const points = resampleStroke([a, b]);
  assert.ok(points.length >= 26);
});

test('crossed strokes are detected and repaired to one face', () => {
  const points = [[0, 0], [10, 10], [0, 10], [10, 0]];
  assert.deepEqual(firstSelfIntersection([...points, points[0]]), [0, 2]);
  const vectors = points.map(([x, y]) => { const v = [1, x / 100, y / 100]; const n = Math.hypot(...v); return v.map((value) => value / n); });
  const repaired = repairLargestFace(points, vectors);
  assert.equal(repaired.repaired, true);
  assert.ok(repaired.points.length >= 2);
});

test('ink mode locks every shared globe control path', () => {
  const stateSource = readFileSync(new URL('../src/core/state.js', import.meta.url), 'utf8');
  const pinSource = readFileSync(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(stateSource, /viewInputLocked = \(\) => state\.gameMode === 'draw' && state\.drawInk/);
  assert.equal((pinSource.match(/if \(viewInputLocked\(\)\) return;/g) || []).length, 5);
  assert.match(pinSource, /export function lockViewInput\(\) \{[\s\S]*resetInput\(\);[\s\S]*state\.targetDist = state\.dist;/);
  assert.match(mainSource, /pointers\.size === 0 && !state\.drawInk/);
  assert.match(mainSource, /if \(!state\.drawInk\) \{[\s\S]*state\.dist =/);
});

test('draw repositioning and reveal reproject the saved geographic shape', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(pageSource, /id="draw-move"[^>]*>Move globe<\/button>/);
  assert.match(interactionSource, /ui\.move\.addEventListener\('click', \(\) => \{[\s\S]*state\.drawInk = !state\.drawInk;[\s\S]*if \(state\.drawInk\) \{[\s\S]*lockViewInput\(\);[\s\S]*Resume drawing/);
  assert.match(interactionSource, /export function refreshDrawPreview\(\) \{[\s\S]*!completed \|\| state\.drawInk \|\| !\['draw', 'draw-reveal'\]\.includes\(state\.gameMode\)[\s\S]*completed\.vectors\.map[\s\S]*projectToScreen/);
  assert.match(mainSource, /setGlobeQuaternion\(globe, state\.yaw, state\.pitch\);\s*refreshDrawPreview\(\);/);
});

test('draw rounds have no timer or comparison control', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const modeSource = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(interactionSource, /timer|roundStartedAt|tickTimer/);
  assert.doesNotMatch(modeSource, /draw-compare|compare-active|Hold to compare/);
  assert.doesNotMatch(pageSource, /draw-timer|draw-compare|Hold to compare/);
});

test('idle drift is limited to the Home Screen', () => {
  const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(mainSource, /idle && state\.gameMode === 'start' \? AUTO_SPIN : 0/);
});
