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

test('draw segments stay in progress until they close at their starting point', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(interactionSource, /const closesLoop = screenPoints\.length >= 3 && Math\.hypot\([\s\S]*?<= SNAP_PX;/);
  assert.match(interactionSource, /if \(!closesLoop\) \{[\s\S]*?Keep drawing and close the loop at the start point\.[\s\S]*?renderPath\(\);[\s\S]*?syncButtons\(\);[\s\S]*?return;/);
  assert.match(interactionSource, /if \(!inProgress\) \{ screenPoints = \[\]; rawVectors = \[\]; segmentStarts = \[\]; \}/);
  assert.match(interactionSource, /inProgress = true; segmentStarts\.push\(screenPoints\.length\); accept\(event\);/);
  assert.match(interactionSource, /if \(inProgress\) \{[\s\S]*?const start = segmentStarts\.pop\(\);[\s\S]*?screenPoints = screenPoints\.slice\(0, start\); rawVectors = rawVectors\.slice\(0, start\);/);
  assert.match(interactionSource, /ui\.submit\.disabled = !completed \|\| inProgress;/);
});

test('draw repositioning reprojects both working and completed geographic shapes', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(pageSource, /id="draw-move"[^>]*aria-label="Move globe"[^>]*title="Move globe"[^>]*>Move<\/button>/);
  assert.match(interactionSource, /ui\.move\.addEventListener\('click', \(\) => \{[\s\S]*state\.drawInk = !state\.drawInk;[\s\S]*if \(state\.drawInk\) \{[\s\S]*lockViewInput\(\);[\s\S]*setMoveLabel\('Resume', 'Resume drawing'\)/);
  assert.match(interactionSource, /export function refreshDrawPreview\(\) \{[\s\S]*\(!completed && !inProgress\)[\s\S]*const vectors = inProgress \? rawVectors : completed\.vectors;[\s\S]*projectToScreen\(inProgress \? vector : new THREE\.Vector3\(\)\.fromArray\(vector\)[\s\S]*renderPath\(screenPoints, !inProgress\);/);
  assert.match(mainSource, /setGlobeQuaternion\(globe, state\.yaw, state\.pitch\);\s*refreshDrawPreview\(\);/);
});

test('draw controls use one action row and keep the floating message hidden while open', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(pageSource, /draw-controls__row"><button id="draw-undo"[\s\S]*?<button id="draw-clear"[\s\S]*?<button id="draw-move"[\s\S]*?<button id="draw-submit"/);
  assert.equal((pageSource.match(/class="draw-controls__row"/g) || []).length, 1);
  assert.match(pageSource, /id="draw-undo"[^>]*aria-label="Undo"[^>]*title="Undo"[\s\S]*?<svg[^>]*width="20"/);
  assert.match(pageSource, /id="draw-clear"[^>]*aria-label="Clear drawing"[^>]*title="Clear drawing"[\s\S]*?<svg[^>]*width="20"/);
  assert.match(interactionSource, /function setControlsVisible\(visible\) \{[\s\S]*ui\.controls\.hidden = !visible;[\s\S]*ui\.message\.hidden = visible;/);
  assert.equal((interactionSource.match(/setControlsVisible\(true\);/g) || []).length, 3);
});

test('a completed loop enters history only when a fresh loop finalizes', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(interactionSource, /if \(completed\) history\.push\(completed\);[\s\S]*completed = \{ vectors/);
  assert.match(interactionSource, /if \(!history\.length\) return; completed = history\.pop\(\);/);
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
