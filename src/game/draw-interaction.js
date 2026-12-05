import * as THREE from 'three';
import { state } from '../core/state.js';
import { polygonArea } from './draw-geometry.js';
import { repairLargestFace, resampleStroke } from './draw-stroke.js';
import { canvas, globe, projectToScreen } from '../globe/scene.js';
import { sphereHit } from '../globe/pin.js';
import { lockViewInput } from '../globe/pin.js';

const MIN_SCREEN_PX = 8;
const MIN_ANGLE_RAD = 0.15 * Math.PI / 180;
const SNAP_PX = 24;
const MIN_AREA_KM2 = 1000;
let ui;
let pointerId = null;
let screenPoints = [];
let rawVectors = [];
let completed = null;
let history = [];
let roundStartedAt = 0;
let timerFrame = 0;
let onSubmit = null;

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

function setMessage(text, warning = false) {
  ui.message.textContent = text;
  ui.message.classList.toggle('warning', warning);
}

function renderPath(points = screenPoints, close = false) {
  if (!points.length) { ui.path.setAttribute('d', ''); ui.closePath.setAttribute('d', ''); return; }
  ui.path.setAttribute('d', `M${points.map((p) => `${p[0]},${p[1]}`).join(' L')}${close ? ' Z' : ''}`);
  ui.closePath.setAttribute('d', !close && points.length >= 3 ? `M${points.at(-1)[0]},${points.at(-1)[1]} L${points[0][0]},${points[0][1]}` : '');
  ui.start.setAttribute('cx', points[0][0]); ui.start.setAttribute('cy', points[0][1]);
  ui.start.hidden = false;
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
  if (screenPoints.length < 3) { setMessage('Draw at least three distinct points.', true); renderPath([]); return; }
  if (Math.hypot(screenPoints.at(-1)[0] - screenPoints[0][0], screenPoints.at(-1)[1] - screenPoints[0][1]) <= SNAP_PX) {
    screenPoints[screenPoints.length - 1] = screenPoints[0]; rawVectors[rawVectors.length - 1] = rawVectors[0].clone();
  }
  const repaired = repairLargestFace(screenPoints, rawVectors);
  const vectors = resampleStroke(repaired.vectors.map((v) => [v.x, v.y, v.z]));
  const area = polygonArea(vectors);
  if (vectors.length < 3 || area < MIN_AREA_KM2) {
    setMessage(area < MIN_AREA_KM2 ? 'That loop is too small. Draw a larger shape.' : 'That stroke could not be closed.', true);
    renderPath([]); return;
  }
  if (completed) history.push(completed);
  history = history.slice(-3);
  completed = { vectors, screenPoints: repaired.points.map((p) => [...p]), repaired: repaired.repaired, areaKm2: area };
  screenPoints = completed.screenPoints; renderPath(screenPoints, true);
  setMessage(repaired.repaired ? 'Crossing repaired. The largest face will be scored.' : 'Shape ready to submit.', repaired.repaired);
  syncButtons();
}

function syncButtons() {
  ui.undo.disabled = !history.length;
  ui.clear.disabled = !completed && !screenPoints.length;
  ui.submit.disabled = !completed;
}

function clear() {
  completed = null; screenPoints = []; rawVectors = []; renderPath([]); ui.start.hidden = true;
  ui.path.classList.remove('submitted'); ui.path.style.fill = 'none';
  setMessage(state.drawInk ? 'Draw one closed loop.' : 'Position the globe, then tap Draw.'); syncButtons();
}

function tickTimer() {
  const seconds = Math.floor((performance.now() - roundStartedAt) / 1000);
  ui.timer.hidden = seconds < 20;
  ui.timer.textContent = `${seconds}s`;
  if (!ui.root.hidden) timerFrame = requestAnimationFrame(tickTimer);
}

export function refreshDrawPreview() {
  if (state.gameMode !== 'draw' || state.drawInk || !completed) return;
  screenPoints = completed.vectors.map((vector) => {
    const point = projectToScreen(new THREE.Vector3().fromArray(vector), new THREE.Vector3());
    return [point.x, point.y];
  });
  completed.screenPoints = screenPoints.map((point) => [...point]);
  renderPath(screenPoints, true);
}

export function beginDrawInteraction({ clue, round, submit }) {
  state.gameMode = 'draw'; state.drawInk = false; state.drawStrokeActive = false;
  onSubmit = submit; history = []; clear();
  ui.clue.textContent = clue; ui.round.textContent = `Round ${round} of 5`;
  ui.root.hidden = false; ui.draw.hidden = false; ui.controls.hidden = true;
  roundStartedAt = performance.now(); cancelAnimationFrame(timerFrame); tickTimer();
}

export function endDrawInteraction() {
  ui.root.hidden = true; state.drawInk = false; state.drawStrokeActive = false; cancelAnimationFrame(timerFrame); renderPath([]);
}

export function initDrawInteraction() {
  ui = {
    root: document.getElementById('draw-ui'), clue: document.getElementById('draw-clue'), round: document.getElementById('draw-round'),
    timer: document.getElementById('draw-timer'), draw: document.getElementById('draw-start'), controls: document.getElementById('draw-controls'),
    undo: document.getElementById('draw-undo'), clear: document.getElementById('draw-clear'), move: document.getElementById('draw-move'), submit: document.getElementById('draw-submit'),
    message: document.getElementById('draw-message'), path: document.getElementById('draw-path'), closePath: document.getElementById('draw-close-path'), start: document.getElementById('draw-start-point'),
  };
  ui.draw.addEventListener('click', () => { state.drawInk = true; lockViewInput(); ui.draw.hidden = true; ui.controls.hidden = false; setMessage('Draw one closed loop.'); });
  ui.move.addEventListener('click', () => {
    state.drawInk = !state.drawInk;
    if (state.drawInk) {
      lockViewInput(); ui.move.textContent = 'Move globe'; setMessage('Draw one closed loop.');
    } else {
      ui.move.textContent = 'Resume drawing'; setMessage('Move the globe, then resume drawing.');
    }
  });
  ui.clear.addEventListener('click', clear);
  ui.undo.addEventListener('click', () => {
    if (!history.length) return; completed = history.pop(); screenPoints = completed.screenPoints.map((p) => [...p]);
    renderPath(screenPoints, true); setMessage('Previous stroke restored.'); syncButtons();
  });
  ui.submit.addEventListener('click', () => { if (completed) onSubmit?.(completed); });
  canvas.addEventListener('pointerdown', (event) => {
    if (state.gameMode !== 'draw' || !state.drawInk || pointerId !== null) return;
    pointerId = event.pointerId; canvas.setPointerCapture(pointerId); state.drawStrokeActive = true;
    screenPoints = []; rawVectors = []; accept(event); setMessage('Finish near the start point.');
  });
  canvas.addEventListener('pointermove', (event) => { if (event.pointerId === pointerId) accept(event); });
  const end = (event) => { if (event.pointerId === pointerId) finishStroke(); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
}
