import * as THREE from 'three';
import { state } from '../core/state.js';
import { polygonArea } from './draw-geometry.js';
import { bboxDiagonal, finalSegmentDistanceToStart, repairLargestFace, resampleStroke } from './draw-stroke.js';
import { canvas, globe, projectToScreen } from '../globe/scene.js';
import { sphereHit } from '../globe/pin.js';
import { lockViewInput } from '../globe/pin.js';
import { drawInkColor } from './draw-ink.js';
import { facingPathData } from './draw-projection.js';

const MIN_SCREEN_PX = 8;
const MIN_ANGLE_RAD = 0.15 * Math.PI / 180;
const SNAP_PX = 30;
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
// A stored or friend drawing shown on the reveal. The frame loop re-projects
// it like the live stroke, so it follows the camera and is not overwritten.
let storedVectors = null;
let storedInk = null; // a friend's chip color on the results screen, else the player's ink
let storedDrawings = [];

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

function renderPath(points = screenPoints, close = false) {
  const ink = (storedVectors && storedInk) || drawInkColor();
  ui.path.style.stroke = ink; ui.path.style.filter = `drop-shadow(0 0 2px color-mix(in srgb, ${ink} 50%, transparent))`;
  if (!points.length) {
    ui.path.setAttribute('d', ''); ui.closePath.setAttribute('d', ''); ui.closeFg.setAttribute('d', '');
    return;
  }
  ui.path.setAttribute('d', `M${points.map((p) => `${p[0]},${p[1]}`).join(' L')}${close ? ' Z' : ''}`);
  const closeD = !close && points.length >= 3 ? `M${points.at(-1)[0]},${points.at(-1)[1]} L${points[0][0]},${points[0][1]}` : '';
  ui.closePath.setAttribute('d', closeD); ui.closeFg.setAttribute('d', closeD);
  ui.start.setAttribute('cx', points[0][0]); ui.start.setAttribute('cy', points[0][1]);
  ui.start.hidden = false;
  // While the player is drawing, the start marker tells them whether lifting
  // now closes the loop; a completed or reviewed shape stays a static dot.
  const open = inProgress && !close;
  const inRange = open && points.length >= 3 && finalSegmentDistanceToStart(points) <= SNAP_PX;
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
  const closesLoop = screenPoints.length >= 3 && finalSegmentDistanceToStart(screenPoints) <= SNAP_PX;
  if (!closesLoop) {
    const nearMiss = screenPoints.length >= 3 && finalSegmentDistanceToStart(screenPoints) <= SNAP_PX * 2;
    setMessage(nearMiss ? 'So close: join the line back to the glowing start dot to close the loop.' : 'Keep drawing and close the loop at the start point.');
    renderPath(); syncButtons();
    return;
  }
  screenPoints[screenPoints.length - 1] = screenPoints[0]; rawVectors[rawVectors.length - 1] = rawVectors[0].clone();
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
  ui.undo.disabled = !inProgress && !history.length;
  ui.clear.disabled = !completed && !screenPoints.length;
  ui.submit.disabled = !completed || inProgress;
}

function clear() {
  storedVectors = null; storedInk = null; storedDrawings = []; ui?.stored?.replaceChildren(); completed = null; screenPoints = []; rawVectors = []; inProgress = false; segmentStarts = []; renderPath([]); ui.start.hidden = true;
  ui.path.classList.remove('submitted'); ui.path.style.fill = 'none';
  state.drawInk = false;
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

function projectStored() {
  return storedVectors.map((vector) => {
    const point = projected(vector);
    return [point.x, point.y];
  }).filter((_, index) => projected(storedVectors[index]).facing);
}

function refreshStoredDrawings() {
  ui.stored.replaceChildren();
  for (const drawing of storedDrawings) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', `draw-path submitted${drawing.selected ? ' is-selected' : ' is-quiet'}`);
    path.setAttribute('d', facingPathData(drawing.vectors, projected));
    path.style.stroke = drawing.color;
    path.style.fill = 'none';
    ui.stored.append(path);
    const anchor = projected(drawing.anchor || drawing.vectors[0]);
    if (!anchor.facing) continue;
    const tag = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    tag.setAttribute('class', `draw-seal-tag${drawing.selected ? ' is-selected' : ' is-quiet'}`);
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', anchor.x); circle.setAttribute('cy', anchor.y); circle.setAttribute('r', drawing.selected ? 13 : 11); circle.style.fill = drawing.color;
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', anchor.x); label.setAttribute('y', anchor.y + 4); label.setAttribute('text-anchor', 'middle'); label.style.fill = drawing.textColor; label.textContent = drawing.initials;
    tag.append(circle, label); ui.stored.append(tag);
  }
}

export function refreshDrawPreview() {
  if (storedDrawings.length && state.gameMode === 'draw-results') { refreshStoredDrawings(); return; }
  if (storedVectors && ['draw-reveal', 'draw-results'].includes(state.gameMode)) {
    ui.path.setAttribute('d', facingPathData(storedVectors, projected));
    refreshStoredDrawings();
    return;
  }
  if ((!completed && !inProgress) || state.drawInk || !['draw', 'draw-reveal'].includes(state.gameMode)) return;
  const vectors = inProgress ? rawVectors : completed.vectors;
  screenPoints = vectors.map((vector) => {
    const point = projectToScreen(inProgress ? vector : new THREE.Vector3().fromArray(vector), new THREE.Vector3());
    return [point.x, point.y];
  });
  if (completed && !inProgress) completed.screenPoints = screenPoints.map((point) => [...point]);
  renderPath(screenPoints, !inProgress);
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
  ui.path.setAttribute('d', facingPathData(storedVectors, projected));
  ui.path.style.stroke = ink || drawInkColor();
}

export function renderStoredDrawPaths(drawings = []) {
  storedVectors = null; storedInk = null;
  storedDrawings = drawings.filter((drawing) => drawing.vectors?.length);
  ui.path.setAttribute('d', '');
  refreshStoredDrawings();
}

// The results screen shows stored rounds on the globe: only the ink overlay,
// with its own header standing in for the round header and controls.
export function beginDrawResults() {
  state.drawInk = false; state.drawStrokeActive = false;
  onSubmit = null; history = []; clear();
  ui.root.classList.add('is-results');
  ui.root.hidden = false; ui.controls.hidden = true; ui.message.hidden = true;
}

export function beginDrawInteraction({ clue, clueNote = '', round, submit }) {
  state.gameMode = 'draw'; state.drawInk = false; state.drawStrokeActive = false;
  onSubmit = submit; history = []; clear();
  ui.clue.textContent = clue; ui.round.textContent = `Round ${round} of 5`;
  if (ui.clueNote) { ui.clueNote.textContent = clueNote; ui.clueNote.hidden = !clueNote; }
  ui.root.classList.remove('is-results');
  ui.root.hidden = false; setControlsVisible(true);
}

export function endDrawInteraction() {
  storedVectors = null; storedInk = null; storedDrawings = []; ui.stored?.replaceChildren(); ui.root.classList.remove('is-results'); ui.root.hidden = true; state.drawInk = false; state.drawStrokeActive = false; renderPath([]);
}

export function initDrawInteraction() {
  ui = {
    root: document.getElementById('draw-ui'), clue: document.getElementById('draw-clue'), clueNote: document.getElementById('draw-clue-note'), round: document.getElementById('draw-round'),
    controls: document.getElementById('draw-controls'),
    undo: document.getElementById('draw-undo'), clear: document.getElementById('draw-clear'), move: document.getElementById('draw-move'), submit: document.getElementById('draw-submit'),
    message: document.getElementById('draw-message'), controlMessage: document.getElementById('draw-message-control'), stored: document.getElementById('draw-stored-paths'), path: document.getElementById('draw-path'), closePath: document.getElementById('draw-close-path'), closeFg: document.getElementById('draw-close-fg'), start: document.getElementById('draw-start-point'),
  };
  ui.move.addEventListener('click', () => {
    state.drawInk = !state.drawInk;
    if (state.drawInk) {
      lockViewInput(); setMoveLabel('Move', 'Move globe');
    } else {
      setMoveLabel('Draw', 'Draw');
    }
    setControlsVisible(true);
    setMessage(state.drawInk ? 'Draw one closed loop.' : 'Drag to spin · Pinch to zoom');
  });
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
    if (!history.length) return; completed = history.pop(); screenPoints = completed.screenPoints.map((p) => [...p]);
    renderPath(screenPoints, true); setMessage('Previous stroke restored.'); syncButtons();
  });
  ui.submit.addEventListener('click', () => { if (completed) { setControlsVisible(true); onSubmit?.(completed); } });
  canvas.addEventListener('pointerdown', (event) => {
    if (state.gameMode !== 'draw' || !state.drawInk || pointerId !== null) return;
    pointerId = event.pointerId; canvas.setPointerCapture(pointerId); state.drawStrokeActive = true;
    if (!inProgress) { screenPoints = []; rawVectors = []; segmentStarts = []; }
    inProgress = true; segmentStarts.push(screenPoints.length); accept(event); setMessage('Finish near the start point.'); syncButtons();
  });
  canvas.addEventListener('pointermove', (event) => { if (event.pointerId === pointerId) accept(event); });
  const end = (event) => { if (event.pointerId === pointerId) finishStroke(); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
}
