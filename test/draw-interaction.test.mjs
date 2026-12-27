import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bboxDiagonal, finalSegmentDistanceToStart, finishIndex, firstSelfIntersection, repairLargestFace, resampleStroke } from '../src/game/draw-stroke.js';

test('Confederate target carries its 1861 clue and target notes override the country fallback', () => {
  const targets = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url), 'utf8')).targets;
  const confederate = targets.find((target) => target.id === 'extent:confederate-states');
  assert.equal(confederate?.clueNote, "1861 boundary, not today's state lines");
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(source, /clueNote: target\.clueNote \|\| \(target\.source === 'country' \? 'main landmass only' : ''\)/);
});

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

test('draw segments stay in progress until the drawn line reaches the start point', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  // The finish test reads the player's own drawn points against FINISH_PX;
  // a final segment merely sweeping past the start no longer closes the loop.
  assert.match(interactionSource, /const finish = screenPoints\.length >= 3 \? finishIndex\(screenPoints, FINISH_PX, from\) : -1;/);
  assert.match(interactionSource, /if \(finish === -1\) \{[\s\S]*?Keep drawing back to the start point to finish the loop\.[\s\S]*?renderPath\(\);[\s\S]*?syncButtons\(\);[\s\S]*?return;/);
  // The stroke is trimmed at the finish point; the start point is never
  // substituted for the player's last point.
  assert.match(interactionSource, /screenPoints = screenPoints\.slice\(0, finish \+ 1\); rawVectors = rawVectors\.slice\(0, finish \+ 1\);/);
  assert.doesNotMatch(interactionSource, /screenPoints\[screenPoints\.length - 1\] = screenPoints\[0\]/);
  assert.doesNotMatch(interactionSource, /rawVectors\[rawVectors\.length - 1\] = rawVectors\[0\]/);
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
  assert.match(interactionSource, /ui\.move\.addEventListener\('click', \(\) => \{[\s\S]*state\.drawInk = !state\.drawInk;[\s\S]*syncPenCursor\(\);[\s\S]*if \(state\.drawInk\) \{[\s\S]*lockViewInput\(\);[\s\S]*setMoveLabel\('Draw', 'Draw'\)/);
  // The working stroke reprojects as drawn; a completed shape reprojects
  // through the shared culled projection (it can swing behind the globe).
  assert.match(interactionSource, /export function refreshDrawPreview\(\) \{[\s\S]*\(!completed && !inProgress\)[\s\S]*if \(inProgress\) \{[\s\S]*rawVectors\.map\(\(vector\) => \{\s*const point = projectToScreen\(vector, new THREE\.Vector3\(\)\);[\s\S]*renderPath\(screenPoints, false\);[\s\S]*const points = renderProjected\(completed\.vectors, true\);/);
  assert.match(mainSource, /setGlobeQuaternion\(globe, state\.yaw, state\.pitch\);\s*refreshDrawPreview\(\);/);
});

test('draw rounds start in Move with controls visible and ready to enter Draw', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(interactionSource, /export function beginDrawInteraction\(\{ clue, clueNote = '', round, label = null, onSkip = null, submit \}\) \{[\s\S]*?state\.drawInk = false;[\s\S]*?syncPenCursor\(\);[\s\S]*?clear\(\);[\s\S]*?setControlsVisible\(true\);/);
  assert.match(interactionSource, /function clear\(\) \{[\s\S]*?state\.drawInk = false;\s*syncPenCursor\(\);[\s\S]*?setMoveLabel\('Draw', 'Draw'\);[\s\S]*?ui\.controlMessage\.textContent = 'Position the globe, then tap Draw\.';/);
});

test('the pen cursor class follows ink mode and resets for results or leaving Sketch', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const modeSource = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  const roundSource = readFileSync(new URL('../src/game/round.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
  assert.match(interactionSource, /export function syncPenCursor\(\) \{\s*canvas\.classList\.toggle\('pen-live', state\.gameMode === 'draw' && state\.drawInk\);\s*\}/);
  assert.match(interactionSource, /state\.drawInk = !state\.drawInk;\s*syncPenCursor\(\);/);
  assert.match(interactionSource, /export function beginDrawResults\(\) \{\s*state\.drawInk = false; state\.drawStrokeActive = false;\s*syncPenCursor\(\);/);
  assert.match(interactionSource, /export function endDrawInteraction\(\) \{[\s\S]*?state\.drawInk = false; state\.drawStrokeActive = false; syncPenCursor\(\);/);
  assert.match(modeSource, /state\.gameMode = 'draw-reveal'; state\.drawInk = false; state\.drawStrokeActive = false;\s*syncPenCursor\(\);/);
  assert.match(roundSource, /state\.drawInk = false;\s*syncPenCursor\(\);\s*state\.drawStrokeActive = false;/);
  assert.match(css, /@media \(pointer: fine\) \{[\s\S]*?#globe\.pen-live,\s*#globe\.pen-live\.dragging \{[\s\S]*?data:image\/svg\+xml,[\s\S]*?\) 3 21, crosshair;/);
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
  assert.match(interactionSource, /completed = history\.pop\(\) \|\| null;/);
});

test('a completed loop enables Undo and Undo removes it through the pointer draw path', () => {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    normalize() { const length = Math.hypot(this.x, this.y, this.z); this.x /= length; this.y /= length; this.z /= length; return this; }
    applyQuaternion() { return this; }
    fromArray(values) { [this.x, this.y, this.z] = values; return this; }
  }
  const THREE = { Vector3 };
  const source = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8')
    .replace(/^import .*;\n/gm, '')
    .replace(/export function /g, 'function ');
  const classListKey = 'class' + 'List';
  const element = () => {
    const node = {
      hidden: false, disabled: false, textContent: '', title: '', style: {},
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name]; },
      attributes: {},
      addEventListener(type, listener) { this.listeners.set(type, listener); },
      listeners: new Map(), append() {}, replaceChildren() {},
    };
    node[classListKey] = { add() {}, remove() {}, toggle() {} };
    return node;
  };
  const ids = Object.fromEntries(['draw-ui', 'draw-clue', 'draw-clue-note', 'draw-round', 'draw-controls', 'draw-undo', 'draw-clear', 'draw-move', 'draw-submit', 'draw-message', 'draw-message-control', 'draw-stored-paths', 'draw-path', 'draw-start-point'].map((id) => [id, element()]));
  const canvas = element();
  canvas.setPointerCapture = () => {};
  const state = { gameMode: 'start', drawInk: false, drawStrokeActive: false };
  const interaction = new Function('THREE', 'state', 'polygonArea', 'bboxDiagonal', 'finalSegmentDistanceToStart', 'finishIndex', 'repairLargestFace', 'resampleStroke', 'canvas', 'globe', 'projectToScreen', 'sphereHit', 'lockViewInput', 'drawInkColor', 'facingPathData', 'document', `${source}; return { initDrawInteraction, beginDrawInteraction };`)(
    THREE, state, () => 500, bboxDiagonal, finalSegmentDistanceToStart, finishIndex,
    (points, vectors) => ({ points, vectors, repaired: false }), () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    canvas, { quaternion: { clone: () => ({ invert: () => ({}) }) } }, () => ({ x: 0, y: 0, facing: true }),
    (x, y) => new THREE.Vector3(x / 100, y / 100, 1).normalize(), () => {}, () => '#ff4d8d', () => '',
    { getElementById: (id) => ids[id] },
  );
  interaction.initDrawInteraction();
  interaction.beginDrawInteraction({ clue: 'Test', round: 1 });
  assert.equal(ids['draw-undo'].disabled, true);
  ids['draw-move'].listeners.get('click')();
  canvas.listeners.get('pointerdown')({ pointerId: 1, clientX: 0, clientY: 0 });
  canvas.listeners.get('pointermove')({ pointerId: 1, clientX: 80, clientY: 0 });
  canvas.listeners.get('pointermove')({ pointerId: 1, clientX: 80, clientY: 80 });
  canvas.listeners.get('pointermove')({ pointerId: 1, clientX: 8, clientY: 6 });
  canvas.listeners.get('pointerup')({ pointerId: 1 });
  assert.equal(ids['draw-undo'].disabled, false);
  ids['draw-undo'].listeners.get('click')();
  assert.equal(ids['draw-undo'].disabled, true);
  assert.equal(ids['draw-path'].getAttribute('d'), '');
});

test('Daily Sketch and Practice start the shared draw interaction', () => {
  const mode = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(mode, /function nextRound\(\) \{[\s\S]*?beginDrawInteraction\(\{/);
  assert.match(mode, /function beginDrawSession\(\) \{[\s\S]*?nextRound\(\);/);
  assert.match(mode, /export function startDailyDrawSession\([\s\S]*?nextRound\(\);/);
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

test('final-segment distance finds the closest point of the last segment, not just its end', () => {
  // The final segment sweeps directly over the start even though neither of
  // its own endpoints sits there.
  assert.equal(finalSegmentDistanceToStart([[0, 0], [5, 5], [-10, 0], [10, 0]]), 0);
  assert.equal(finalSegmentDistanceToStart([[0, 0], [10, 10], [10, 0]]), 10);
  assert.equal(finalSegmentDistanceToStart([[0, 0]]), Infinity);
});

test('the toggle label reads Move / Draw, and the finish radius is on-the-dot tight', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const finishRadius = Number(interactionSource.match(/const FINISH_PX = (\d+);/)[1]);
  assert.ok(finishRadius >= 12 && finishRadius <= 16, 'FINISH_PX sits in the 12-16px on-the-dot range');
  assert.match(interactionSource, /setMoveLabel\('Move', 'Move globe'\)/);
  assert.match(interactionSource, /setMoveLabel\('Draw', 'Draw'\)/);
  assert.doesNotMatch(interactionSource, /Resume/);
});

test('finishIndex credits a drawn point on the dot, never a segment sweeping past', () => {
  const radius = 14;
  // A drawn point inside the radius, after leaving the start, qualifies.
  assert.equal(finishIndex([[0, 0], [100, 0], [100, 100], [8, 6]], radius), 3);
  // The final segment sweeps straight over the start 20px away, but no drawn
  // point is inside the radius: no finish.
  assert.equal(finishIndex([[0, 0], [100, 0], [-20, 0], [60, 0]], radius), -1);
  // Overshoot after the first qualifying point is trimmed away.
  assert.equal(finishIndex([[0, 0], [100, 0], [100, 100], [10, 0], [30, 0]], radius), 3);
  // The initial departure from the dot is not a finish.
  assert.equal(finishIndex([[0, 0], [5, 0], [30, 0], [60, 0]], radius), -1);
  // Fewer than three drawn points never finishes.
  assert.equal(finishIndex([[0, 0], [5, 0]], radius), -1);
});

test('a near miss within twice the snap distance names itself as nearly closed', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(interactionSource, /const nearMiss = screenPoints\.length >= 3 && finalSegmentDistanceToStart\(screenPoints\) <= SNAP_PX \* 2;/);
  assert.match(interactionSource, /So close: join the line back to the glowing start dot to close the loop\./);
});

test('the dashed closing-gap guide is gone from the overlay, its styles and the renderer', () => {
  const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(pageSource, /draw-close-path|draw-close-fg/);
  assert.doesNotMatch(css, /\.draw-close-path|\.draw-close-fg/);
  assert.doesNotMatch(interactionSource, /closePath|closeFg/);
});

test('the start marker pulses while open and switches to an in-range state on the dot', () => {
  const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(css, /\.draw-start-point\.open \{ animation: draw-start-pulse/);
  // The glow follows the current drawn point against FINISH_PX, so it means
  // "lift here and the loop is finished", nothing looser.
  assert.match(interactionSource, /const last = points\.at\(-1\);/);
  assert.match(interactionSource, /const inRange = open && points\.length >= 3 && Math\.hypot\(last\[0\] - points\[0\]\[0\], last\[1\] - points\[0\]\[1\]\) <= FINISH_PX;/);
  assert.match(interactionSource, /ui\.start\.classList\.toggle\('in-range', inRange\);/);
});

test('the Quit button and its handler are gone; the X exit is the only way out', () => {
  const pageSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const modeSource = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  const dailyDrawSource = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  assert.doesNotMatch(pageSource, /draw-quit/);
  assert.doesNotMatch(modeSource, /quit|Quit/);
  assert.doesNotMatch(dailyDrawSource, /onQuit/);
  assert.match(pageSource, /<button class="icon-close home-nav" type="button" aria-label="Go home">×<\/button>\s*<header class="draw-header glass">/);
});

test('bboxDiagonal measures the screen-space bounding box diagonal of a loop', () => {
  assert.equal(bboxDiagonal([[0, 0], [60, 0], [60, 80], [0, 80]]), 100);
  assert.equal(bboxDiagonal([[5, -5], [25, -5], [25, 35], [5, 35], [15, 15]]), Math.hypot(20, 40));
});

test('the drawing-size floor is 20 km2 and also requires a 48px screen diagonal to close', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(interactionSource, /const MIN_AREA_KM2 = 20;/);
  assert.match(interactionSource, /const MIN_CLOSE_DIAGONAL_PX = 48;/);
  assert.match(interactionSource, /const diagonal = bboxDiagonal\(repaired\.points\);/);
  assert.match(interactionSource, /if \(area < MIN_AREA_KM2 \|\| diagonal < MIN_CLOSE_DIAGONAL_PX\) \{/);
});

test('a loop under the floor or screen diagonal is restored to before the closing segment, not discarded', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(interactionSource, /if \(area < MIN_AREA_KM2 \|\| diagonal < MIN_CLOSE_DIAGONAL_PX\) \{[\s\S]*?const start = segmentStarts\.pop\(\);[\s\S]*?screenPoints = screenPoints\.slice\(0, start\); rawVectors = rawVectors\.slice\(0, start\);[\s\S]*?inProgress = screenPoints\.length > 0;[\s\S]*?That loop is too small\. Draw a larger shape\.[\s\S]*?return;/);
  // The degenerate (fewer than 3 vertices) case is out of scope for the floor
  // change and keeps its own message and its old discard-everything behavior.
  assert.match(interactionSource, /if \(vectors\.length < 3\) \{[\s\S]*?That stroke could not be closed\.[\s\S]*?inProgress = false; renderPath\(\[\]\); syncButtons\(\); return;/);
});

test('a ~500 km2 loop with a wide screen diagonal clears both floors; a 19 km2 loop or a 20px-square loop does not', () => {
  const interactionSource = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  const minArea = Number(interactionSource.match(/const MIN_AREA_KM2 = (\d+);/)[1]);
  const minDiagonal = Number(interactionSource.match(/const MIN_CLOSE_DIAGONAL_PX = (\d+);/)[1]);
  assert.ok(500 >= minArea, 'a 500 km2 loop clears the area floor');
  assert.ok(bboxDiagonal([[0, 0], [60, 0], [60, 60], [0, 60]]) >= minDiagonal, 'a 60px-square loop clears the screen floor');
  assert.ok(19 < minArea, 'a 19 km2 loop sits under the area floor');
  assert.ok(bboxDiagonal([[0, 0], [20, 0], [20, 20], [0, 20]]) < minDiagonal, 'a 20px-square loop sits under the screen floor');
});

test('the reveal outline draws a 1px #141a26 keyline at 70% outside the cream casing', () => {
  const src = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  // Colour and opacity: #141a26 = rgb(20,26,38), alpha .7.
  assert.match(src, /const KEYLINE_COLOR = 'rgba\(20,26,38,\.7\)';/);
  // Width.
  assert.match(src, /const KEYLINE_WIDTH_PX = 1;/);
  // Four hard (no blur) offsets, one per side.
  assert.match(src, /\[\[KEYLINE_WIDTH_PX, 0\], \[-KEYLINE_WIDTH_PX, 0\], \[0, KEYLINE_WIDTH_PX\], \[0, -KEYLINE_WIDTH_PX\]\]/);
  assert.match(src, /drop-shadow\(\$\{x\}px \$\{y\}px 0 \$\{KEYLINE_COLOR\}\)/);
  // Position: the casing comes first in the chain, the keyline after it, so it outlines the casing.
  assert.match(src, /const REVEAL_CASING = `\$\{LIGHT_CASING\} \$\{REVEAL_KEYLINE\}`;/);
  // The stored reveal paths use it; the carve-out is gone.
  assert.match(src, /path\.style\.filter = layer\.lineStyle\?\.glow \? `[^`]*` : REVEAL_CASING;/);
  assert.doesNotMatch(src, /carved out pending/);
  // The live drawing preview keeps the casing alone.
  assert.match(src, /ui\.path\.style\.filter = LIGHT_CASING;/);
});
