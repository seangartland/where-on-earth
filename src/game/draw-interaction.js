import * as THREE from 'three';
import { state } from '../core/state.js';
import { polygonArea } from './draw-geometry.js';
import { bboxDiagonal, finalSegmentDistanceToStart, finishIndex, repairLargestFace, resampleStroke } from './draw-stroke.js';
import { canvas, globe, projectToScreen } from '../globe/scene.js';
import { sphereHit } from '../globe/pin.js';
import { lockViewInput } from '../globe/pin.js';
import { drawInkColor } from './draw-ink.js';
import { facingPathData } from './draw-projection.js';
import { pinAsideFor, PIN_LEADER_OPACITY, PIN_LEADER_WIDTH } from './draw-pin-aside.js';

// A light casing around the coloured line and seal discs on the globe: the
// terrain can match any ink, so near-white separates the shape from it. The
// line itself stays the player's colour at full strength.
const LIGHT_CASING = 'drop-shadow(0 0 1.5px rgba(246,237,216,.9))';
// The reveal keyline: 1px #141a26 at 70% opacity, drawn outside the casing.
// Measured on real reveal frames (CASING-TABLE-REAL): the casing renders as a
// soft fringe, so on bright ground the keyline is the real edge (bright ice
// 5.94:1, bright sand 3.79:1 at 70%). Four hard 1px offset shadows chained
// after the casing outline everything painted before them, casing included.
const KEYLINE_COLOR = 'rgba(20,26,38,.7)';
const KEYLINE_WIDTH_PX = 1;
const REVEAL_KEYLINE = [[KEYLINE_WIDTH_PX, 0], [-KEYLINE_WIDTH_PX, 0], [0, KEYLINE_WIDTH_PX], [0, -KEYLINE_WIDTH_PX]]
  .map(([x, y]) => `drop-shadow(${x}px ${y}px 0 ${KEYLINE_COLOR})`).join(' ');
const REVEAL_CASING = `${LIGHT_CASING} ${REVEAL_KEYLINE}`;
const MIN_SCREEN_PX = 8;
const MIN_ANGLE_RAD = 0.15 * Math.PI / 180;
const SNAP_PX = 30;
// The player's own line must land this close to the start point to finish the
// loop: the start dot draws at r 6 (r 9 in range), so this reads as "on the
// dot", not "near the dot". SNAP_PX is only the wider near-miss message band.
const FINISH_PX = 14;
const MIN_AREA_KM2 = 20;
const MIN_CLOSE_DIAGONAL_PX = 48;
let ui;
let pointerId = null;
let screenPoints = [];
let rawVectors = [];
let completed = null;
let history = [];
let inProgress = false;
let segmentStarts = [];
let onSubmit = null;
let onSkipRound = null;
// A stored or friend drawing shown on the reveal. The frame loop re-projects
// it like the live stroke, so it follows the camera and is not overwritten.
let storedVectors = null;
let storedInk = null; // a friend's chip color on the results screen, else the player's ink
// The results globe's layers, one per drawing (renderStoredDrawPaths). Their
// SVG nodes are built once per paint and only re-positioned per frame.
let storedDrawings = [];
const SVG_NS = 'http://www.w3.org/2000/svg';

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

function setMessage(text, warning = false) {
  // One guidance line at a time (Sean, 2026-12-06): before the controls
  // open, guidance floats over the globe; while drawing, the same text
  // belongs in the hint line above the buttons, never in both places.
  const target = ui.controls.hidden ? ui.message : ui.controlMessage;
  target.textContent = text;
  target.classList.toggle('warning', warning);
}

function setControlsVisible(visible) {
  ui.controls.hidden = !visible;
  ui.message.hidden = visible;
}

function setMoveLabel(text, accessibleLabel) {
  ui.move.textContent = text;
  ui.move.setAttribute('aria-label', accessibleLabel);
  ui.move.title = accessibleLabel;
}

export function syncPenCursor() {
  canvas.classList.toggle('pen-live', state.gameMode === 'draw' && state.drawInk);
}

// `facing` (one flag per point) marks a projected drawing that may cross the
// limb: the path is culled there and the start dot hides behind the globe.
function renderPath(points = screenPoints, close = false, facing = null) {
  const ink = (storedVectors && storedInk) || drawInkColor();
  ui.path.style.stroke = ink; ui.path.style.filter = LIGHT_CASING;
  if (!points.length) {
    ui.path.setAttribute('d', '');
    return;
  }
  ui.path.setAttribute('d', facing
    ? facingPathData(points, (p, index) => ({ x: p[0], y: p[1], facing: facing[index] }), close)
    : `M${points.map((p) => `${p[0]},${p[1]}`).join(' L')}${close ? ' Z' : ''}`);
  // A ring cut at the limb is open runs: filling them would paint wedges.
  ui.path.classList.toggle('is-cut', Boolean(facing?.some((visible) => !visible)));
  ui.start.setAttribute('cx', points[0][0]); ui.start.setAttribute('cy', points[0][1]);
  ui.start.hidden = Boolean(facing && !facing[0]);
  // While the player is drawing, the start marker tells them whether lifting
  // now finishes the loop: the last drawn point is on the dot. A completed
  // or reviewed shape stays a static dot.
  const open = inProgress && !close;
  const last = points.at(-1);
  const inRange = open && points.length >= 3 && Math.hypot(last[0] - points[0][0], last[1] - points[0][1]) <= FINISH_PX;
  ui.start.classList.toggle('open', open);
  ui.start.classList.toggle('in-range', inRange);
  ui.start.setAttribute('r', inRange ? 9 : 6);
  ui.start.style.fill = inRange ? ink : '#fff';
  ui.start.style.stroke = inRange ? '#fff' : ink;
}

function localHit(event) {
  const world = sphereHit(event.clientX, event.clientY, new THREE.Vector3());
  return world?.applyQuaternion(globe.quaternion.clone().invert()).normalize() || null;
}

function accept(event) {
  const vector = localHit(event);
  if (!vector) return;
  const point = [event.clientX, event.clientY];
  if (screenPoints.length) {
    const lastPoint = screenPoints.at(-1); const lastVector = rawVectors.at(-1);
    const screenTravel = Math.hypot(point[0] - lastPoint[0], point[1] - lastPoint[1]);
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(vector, lastVector))));
    if (screenTravel < MIN_SCREEN_PX && angle < MIN_ANGLE_RAD) return;
  }
  screenPoints.push(point); rawVectors.push(vector); renderPath();
}

function finishStroke() {
  state.drawStrokeActive = false;
  pointerId = null;
  // The final approach is the segment that just ended: earlier passes near
  // the start do not finish a loop the player is still drawing. The finish
  // point is the first drawn point that gets back on the dot; anything drawn
  // after it is overshoot and is dropped.
  const from = Math.max(1, segmentStarts.at(-1) ?? 1);
  const finish = screenPoints.length >= 3 ? finishIndex(screenPoints, FINISH_PX, from) : -1;
  if (finish === -1) {
    const nearMiss = screenPoints.length >= 3 && finalSegmentDistanceToStart(screenPoints) <= SNAP_PX * 2;
    setMessage(nearMiss ? 'So close: join the line back to the glowing start dot to close the loop.' : 'Keep drawing back to the start point to finish the loop.');
    renderPath(); syncButtons();
    return;
  }
  screenPoints = screenPoints.slice(0, finish + 1); rawVectors = rawVectors.slice(0, finish + 1);
  const repaired = repairLargestFace(screenPoints, rawVectors);
  const vectors = resampleStroke(repaired.vectors.map((v) => [v.x, v.y, v.z]));
  if (vectors.length < 3) {
    setMessage('That stroke could not be closed.', true);
    inProgress = false; renderPath([]); syncButtons(); return;
  }
  const area = polygonArea(vectors);
  const diagonal = bboxDiagonal(repaired.points);
  if (area < MIN_AREA_KM2 || diagonal < MIN_CLOSE_DIAGONAL_PX) {
    // Too small to keep as drawn: restore the working loop to its state
    // before this closing segment (as if Undo were pressed once) instead
    // of discarding everything the player drew.
    const start = segmentStarts.pop();
    screenPoints = screenPoints.slice(0, start); rawVectors = rawVectors.slice(0, start);
    inProgress = screenPoints.length > 0;
    if (!inProgress) ui.start.hidden = true;
    renderPath();
    setMessage('That loop is too small. Draw a larger shape.', true);
    syncButtons();
    return;
  }
  if (completed) history.push(completed);
  history = history.slice(-3);
  completed = { vectors, screenPoints: repaired.points.map((p) => [...p]), repaired: repaired.repaired, areaKm2: area };
  screenPoints = completed.screenPoints; rawVectors = []; inProgress = false; segmentStarts = []; renderPath(screenPoints, true);
  setMessage(repaired.repaired ? 'Crossing repaired. The largest face will be scored.' : 'Shape ready to submit.', repaired.repaired);
  syncButtons();
}

function syncButtons() {
  // `completed` is the stroke currently on the canvas.  History only holds
  // the strokes it replaced, so it is empty after the first loop finishes.
  // Undo must be available for that first completed loop as well.
  ui.undo.disabled = !inProgress && !completed;
  ui.clear.disabled = !completed && !screenPoints.length;
  ui.submit.disabled = !completed || inProgress;
}

function clear() {
  storedVectors = null; storedInk = null; disposeStoredDrawings(); completed = null; screenPoints = []; rawVectors = []; inProgress = false; segmentStarts = []; renderPath([]); ui.start.hidden = true;
  ui.path.classList.remove('submitted'); ui.path.style.fill = 'none';
  state.drawInk = false;
  syncPenCursor();
  setMoveLabel('Draw', 'Draw');
  ui.message.textContent = 'Position the globe, then tap Draw.';
  ui.message.classList.remove('warning');
  ui.controlMessage.textContent = 'Position the globe, then tap Draw.';
  ui.controlMessage.classList.remove('warning');
  syncButtons();
}

function projected(vector) {
  return projectToScreen(vector?.isVector3 ? vector : new THREE.Vector3().fromArray(vector), new THREE.Vector3());
}

// Re-project a drawing through the shared culling (draw-projection.js).
function renderProjected(vectors, close) {
  const points = vectors.map(projected);
  renderPath(points.map((point) => [point.x, point.y]), close, points.map((point) => point.facing));
  return points;
}

// The visible map and the top card edge, for the pin-aside fallback.
function pinBounds() {
  const svg = ui.stored?.ownerSVGElement;
  const box = svg?.getBoundingClientRect?.();
  const bounds = box && box.width ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null;
  const card = ui.round?.getBoundingClientRect?.();
  const top = card && card.height && !ui.round.closest?.('[hidden]') ? card.bottom : -Infinity;
  return { bounds, top };
}

function refreshStoredDrawings() {
  const { bounds, top } = pinBounds();
  for (const layer of storedDrawings) {
    const d = facingPathData(layer.vectors, projected, true);
    layer.path.setAttribute('d', d);
    layer.path.classList.toggle('is-cut', !d.endsWith('Z'));
    const anchor = projected(layer.anchor);
    const shown = anchor.facing;
    layer.tag.style.display = anchor.facing ? '' : 'none';
    // Pin-aside: a small outline would sit under its own medallion, so the
    // medallion moves off it with a leader. Outline scale never changes.
    const facingPoints = shown ? layer.vectors.map(projected).filter((point) => point.facing) : [];
    const pin = shown ? pinAsideFor(facingPoints, layer.diameter, bounds, top) : { pinned: false };
    layer.leader.style.display = pin.pinned ? '' : 'none';
    if (pin.pinned) {
      layer.tag.setAttribute('transform', `translate(${pin.centre.x} ${pin.centre.y})`);
      const { x1, y1, x2, y2 } = pin.leader;
      layer.leader.setAttribute('x1', x1); layer.leader.setAttribute('y1', y1);
      layer.leader.setAttribute('x2', x2); layer.leader.setAttribute('y2', y2);
    } else if (shown) {
      layer.tag.setAttribute('transform', `translate(${anchor.x} ${anchor.y})`);
    }
  }
}

export function refreshDrawPreview() {
  // Once the all-drawings view is up (the reveal or the results), the layers
  // own the globe: they follow the camera, and no second copy of the stroke
  // paints underneath them.
  if (storedDrawings.length && ['draw-reveal', 'draw-results'].includes(state.gameMode)) { refreshStoredDrawings(); return; }
  if (storedVectors && ['draw-reveal', 'draw-results'].includes(state.gameMode)) {
    renderProjected(storedVectors, storedVectors.length > 2);
    return;
  }
  if ((!completed && !inProgress) || state.drawInk || !['draw', 'draw-reveal'].includes(state.gameMode)) return;
  if (inProgress) {
    // The stroke being drawn is on the visible face (the view is locked).
    screenPoints = rawVectors.map((vector) => {
      const point = projectToScreen(vector, new THREE.Vector3());
      return [point.x, point.y];
    });
    renderPath(screenPoints, false);
    return;
  }
  // A completed stroke can swing behind the globe (moving the view, or the
  // antipodal reveal spin): culled like every stored drawing.
  const points = renderProjected(completed.vectors, true);
  screenPoints = points.map((point) => [point.x, point.y]);
  completed.screenPoints = screenPoints.map((point) => [...point]);
}

// Results and friend chips use the same SVG ink overlay as a live drawing.
// Stored vectors are globe-local; refreshDrawPreview re-projects them every
// frame, so the path stays on the shape while the reveal camera moves.
// `ink` paints a friend's drawing in their chip color; omitted, the
// player's own ink.
export function renderStoredDrawPath(vectors = [], ink = null) {
  if (!ui) return;
  storedVectors = vectors.length ? vectors : null;
  storedInk = ink;
  ui.path.classList.add('submitted'); ui.path.style.fill = `${ink || drawInkColor()}47`;
  if (!storedVectors) { renderPath([]); return; }
  renderProjected(storedVectors, storedVectors.length > 2);
}

function disposeStoredDrawings() {
  storedDrawings = [];
  ui?.stored?.replaceChildren();
}

// The results globe: every drawing of the round at once, each a path and a
// small round seal tag at its first vertex in the player's seal colour.
// `layers` come from roundDrawingLayers (selected last, so it paints on top):
// { vectors, color, textColor, initials, selected }. The previous round's
// nodes are disposed here, so nothing survives a round change.
export function renderStoredDrawPaths(layers = []) {
  if (!ui) return;
  storedVectors = null; storedInk = null;
  renderPath([]); ui.start.hidden = true;
  disposeStoredDrawings();
  const paths = document.createElementNS(SVG_NS, 'g');
  const tags = document.createElementNS(SVG_NS, 'g');
  const leaders = document.createElementNS(SVG_NS, 'g');
  for (const layer of layers.filter((item) => item.vectors?.length)) {
    const tone = layer.selected ? 'is-selected' : 'is-quiet';
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', `draw-stored-path ${tone}`);
    path.style.stroke = layer.color;
    // Casing, then the keyline outside it. Glow lines keep their glow only.
    // Styles are reveal/results only; drawing remains solid.
    path.style.filter = layer.lineStyle?.glow ? `drop-shadow(0 0 6px ${layer.color}73)` : REVEAL_CASING;
    if (layer.lineStyle?.dash) { path.setAttribute('stroke-dasharray', layer.lineStyle.dash); if (layer.lineStyle.name === 'dot' || layer.lineStyle.name === 'dash-dot') path.setAttribute('stroke-linecap', 'round'); }
    path.style.fill = layer.selected ? `${layer.color}47` : 'none';
    const tag = document.createElementNS(SVG_NS, 'g');
    tag.setAttribute('class', `draw-seal-tag ${tone}`);
    const disc = document.createElementNS(SVG_NS, 'circle');
    disc.setAttribute('r', layer.selected ? 12 : 10);
    disc.style.fill = layer.color;
    const label = document.createElementNS(SVG_NS, 'text');
    label.setAttribute('text-anchor', 'middle'); label.setAttribute('dy', '.35em');
    label.style.fill = layer.textColor;
    label.textContent = layer.initials;
    tag.append(disc, label);
    const leader = document.createElementNS(SVG_NS, 'line');
    leader.setAttribute('class', 'draw-seal-leader');
    leader.style.stroke = layer.color; leader.style.strokeWidth = String(PIN_LEADER_WIDTH); leader.style.opacity = String(PIN_LEADER_OPACITY);
    leader.style.display = 'none';
    paths.append(path); tags.append(tag); leaders.append(leader);
    storedDrawings.push({ vectors: layer.vectors, anchor: layer.vectors[0], path, tag, leader, diameter: (layer.selected ? 12 : 10) * 2 });
  }
  // Medallion layer first, outlines above it, so a pinned-aside outline is never covered.
  ui.stored.append(leaders, tags, paths);
  refreshStoredDrawings();
}

// The results screen shows stored rounds on the globe: only the ink overlay,
// with its own header standing in for the round header and controls.
export function beginDrawResults() {
  state.drawInk = false; state.drawStrokeActive = false;
  syncPenCursor();
  onSubmit = null; onSkipRound = null; history = []; clear();
  ui.root.classList.add('is-results');
  ui.root.hidden = false; ui.controls.hidden = true; ui.message.hidden = true;
}

// `label` replaces the "Round n of 5" header (the practice shape reads
// "Practice"); `onSkip` shows a Skip text button beside it.
export function beginDrawInteraction({ clue, clueNote = '', round, label = null, onSkip = null, submit }) {
  state.gameMode = 'draw'; state.drawInk = false; state.drawStrokeActive = false;
  syncPenCursor();
  onSubmit = submit; onSkipRound = onSkip; history = []; clear();
  ui.clue.textContent = clue; ui.round.textContent = label ?? `Round ${round} of 5`;
  if (ui.skip) ui.skip.hidden = !onSkip;
  if (ui.clueNote) { ui.clueNote.textContent = clueNote; ui.clueNote.hidden = !clueNote; }
  ui.root.classList.remove('is-results');
  ui.root.hidden = false; setControlsVisible(true);
}

export function endDrawInteraction() {
  onSkipRound = null; if (ui.skip) ui.skip.hidden = true;
  storedVectors = null; storedInk = null; disposeStoredDrawings(); ui.root.classList.remove('is-results'); ui.root.hidden = true; state.drawInk = false; state.drawStrokeActive = false; syncPenCursor(); renderPath([]);
}

export function initDrawInteraction() {
  ui = {
    root: document.getElementById('draw-ui'), clue: document.getElementById('draw-clue'), clueNote: document.getElementById('draw-clue-note'), round: document.getElementById('draw-round'),
    controls: document.getElementById('draw-controls'), skip: document.getElementById('draw-skip'),
    undo: document.getElementById('draw-undo'), clear: document.getElementById('draw-clear'), move: document.getElementById('draw-move'), submit: document.getElementById('draw-submit'),
    message: document.getElementById('draw-message'), controlMessage: document.getElementById('draw-message-control'), stored: document.getElementById('draw-stored-paths'), path: document.getElementById('draw-path'), start: document.getElementById('draw-start-point'),
  };
  ui.move.addEventListener('click', () => {
    state.drawInk = !state.drawInk;
    syncPenCursor();
    if (state.drawInk) {
      lockViewInput(); setMoveLabel('Move', 'Move globe');
    } else {
      setMoveLabel('Draw', 'Draw');
    }
    setControlsVisible(true);
    setMessage(state.drawInk ? 'Draw one closed loop.' : 'Drag to spin · Pinch to zoom');
  });
  ui.skip?.addEventListener('click', () => onSkipRound?.());
  ui.clear.addEventListener('click', clear);
  ui.undo.addEventListener('click', () => {
    if (inProgress) {
      const start = segmentStarts.pop();
      screenPoints = screenPoints.slice(0, start); rawVectors = rawVectors.slice(0, start);
      inProgress = screenPoints.length > 0;
      if (!inProgress) ui.start.hidden = true;
      renderPath(); setMessage(inProgress ? 'Last segment removed.' : 'Draw one closed loop.'); syncButtons();
      return;
    }
    if (!completed) return;
    completed = history.pop() || null;
    screenPoints = completed ? completed.screenPoints.map((p) => [...p]) : [];
    if (!completed) ui.start.hidden = true;
    renderPath(screenPoints, Boolean(completed));
    setMessage(completed ? 'Previous stroke restored.' : 'Draw one closed loop.'); syncButtons();
  });
  ui.submit.addEventListener('click', () => { if (completed) { setControlsVisible(true); onSubmit?.(completed); } });
  canvas.addEventListener('pointerdown', (event) => {
    if (state.gameMode !== 'draw' || !state.drawInk || pointerId !== null) return;
    pointerId = event.pointerId; canvas.setPointerCapture(pointerId); state.drawStrokeActive = true;
    if (!inProgress) { screenPoints = []; rawVectors = []; segmentStarts = []; }
    inProgress = true; segmentStarts.push(screenPoints.length); accept(event); setMessage('Finish on the start point.'); syncButtons();
  });
  canvas.addEventListener('pointermove', (event) => { if (event.pointerId === pointerId) accept(event); });
  const end = (event) => { if (event.pointerId === pointerId) finishStroke(); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
}
