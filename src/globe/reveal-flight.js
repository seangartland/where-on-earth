// The Sketch far reveal on the globe: hold on the sketch, fly the camera to the
// answer along a great circle while a dashed trail line grows behind the
// camera centre, then hand back to the normal reveal damping so the camera
// settles on the answer-only frame. The decision and the timing maths live in
// game/draw-far-reveal.js; this file only drives the camera and the line.
//
// It never touches the existing frame-both / answer-only solvers: callers
// pass in the views those solvers produced.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { DEG, FOV, SCENE_MIN_DIST, PITCH_LIMIT } from '../core/config.js';
import { state } from '../core/state.js';
import { globe } from './scene.js';
import { projectUnderView, solveRevealFraming, solvePointCenteredFraming } from './reveal-framing.js';
import {
  HOLD_MS, TRAIL_DASH_PT, TRAIL_OPACITY, TRAIL_WIDTH_PT,
  easeInOutCubic, flightPeakZoom, flightZoomAt, trailPoints,
} from '../game/draw-far-reveal.js';

const TRAIL_RADIUS = 1.003;

let flight = null; // { plan, ..., phase, elapsed } while a far reveal is running
let trail = null; // { mesh, geo, mat }
let cleanupInput = null;

// View (yaw, pitch, dist) the existing solver picks for a bounding cap. Same
// maths as reveal.js frameRevealCap, minus the state writes, so the size guard
// and the far reveal can read a solved view without moving the camera.
export function solveCapView(cap, strip) {
  const center = new THREE.Vector3(...cap.center).normalize();
  const reference = Math.abs(center.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3().crossVectors(reference, center).normalize();
  const radius = Math.min(84, cap.radiusDeg) * DEG;
  const a = center.clone().multiplyScalar(Math.cos(radius)).addScaledVector(tangent, Math.sin(radius));
  const b = center.clone().multiplyScalar(Math.cos(radius)).addScaledVector(tangent, -Math.sin(radius));
  return solveRevealFraming({
    a, b, safeTop: strip.safeTop, safeBottom: strip.safeBottom,
    viewW: state.viewW, viewH: state.viewH,
    fov: FOV, deg: DEG, pitchLimit: PITCH_LIMIT, sceneMinDist: SCENE_MIN_DIST,
    currentYaw: state.yaw, currentPitch: state.pitch,
  });
}

// Screen projection of globe-local [x, y, z] points under a solved view.
export function projectPointsUnderView(points, view) {
  return points.map(([x, y, z]) => projectUnderView({ x, y, z }, view.yaw, view.pitch, view.dist, state.viewW, state.viewH, FOV, DEG));
}

function pointInSafeArea(point, strip) {
  const p = projectUnderView({ x: point[0], y: point[1], z: point[2] }, state.yaw, state.pitch, state.dist, state.viewW, state.viewH, FOV, DEG);
  return p.facing && p.x >= 0 && p.x <= state.viewW && p.y >= strip.safeTop && p.y <= strip.safeBottom;
}

function buildTrail(ink) {
  clearTrail();
  const geo = new LineSegmentsGeometry();
  const mat = new LineMaterial({
    color: ink,
    linewidth: TRAIL_WIDTH_PT,
    transparent: true,
    opacity: TRAIL_OPACITY,
    dashed: true,
    dashSize: 0.02,
    gapSize: 0.013,
    depthTest: true,
    depthWrite: false,
  });
  mat.resolution.set(state.viewW, state.viewH);
  const mesh = new LineSegments2(geo, mat);
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  globe.add(mesh);
  trail = { mesh, geo, mat };
}

function drawTrail(path, progress) {
  if (!trail) return;
  const pts = trailPoints(path, progress);
  if (pts.length < 2) { trail.mesh.visible = false; return; }
  const pos = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    pos.push(a[0] * TRAIL_RADIUS, a[1] * TRAIL_RADIUS, a[2] * TRAIL_RADIUS, b[0] * TRAIL_RADIUS, b[1] * TRAIL_RADIUS, b[2] * TRAIL_RADIUS);
  }
  trail.mesh.visible = true;
  trail.geo.setPositions(pos);
  trail.mesh.computeLineDistances();
  // Dash lengths are world units; keep them 6 on / 4 off in screen points at
  // the current zoom (world units per point at the surface under the camera).
  const worldPerPt = (2 * Math.max(state.dist - 1, 0.02) * Math.tan((FOV / 2) * DEG)) / Math.max(state.viewH, 1);
  trail.mat.dashSize = TRAIL_DASH_PT.on * worldPerPt;
  trail.mat.gapSize = TRAIL_DASH_PT.off * worldPerPt;
  trail.mat.resolution.set(state.viewW, state.viewH);
}

function clearTrail() {
  if (!trail) return;
  globe.remove(trail.mesh);
  trail.geo.dispose();
  trail.mat.dispose();
  trail = null;
}

function stopInputWatch() { cleanupInput?.(); cleanupInput = null; }

export function clearFarReveal() {
  stopInputWatch();
  flight = null;
  clearTrail();
}

export function farRevealActive() { return flight !== null; }

function settle() {
  const f = flight;
  if (!f) return;
  stopInputWatch();
  flight = null;
  drawTrail(f.plan.path, 1);
  state.revealView = { yaw: f.end.yaw, pitch: f.end.pitch };
  state.targetDist = f.end.dist;
  state.vYaw = state.vPitch = state.autoSpin = 0;
  state.revealArrival = f.onSettled;
}

// A touch during the flight ends it at once and lands on the answer frame; the
// round never waits on the animation (same rule as the antipodal sequence).
function watchInput() {
  const doc = globalThis.document;
  const onInput = () => {
    const f = flight;
    if (!f) return;
    const done = f.onSettled;
    stopInputWatch();
    flight = null;
    drawTrail(f.plan.path, 1);
    state.revealView = null;
    state.revealArrival = null;
    done();
  };
  doc?.addEventListener?.('pointerdown', onInput, true);
  doc?.addEventListener?.('wheel', onInput, true);
  cleanupInput = () => {
    doc?.removeEventListener?.('pointerdown', onInput, true);
    doc?.removeEventListener?.('wheel', onInput, true);
  };
}

// Begin the far reveal. `guess` is the sketch centroid (globe-local unit
// vector), `sketchView` the sketch-only frame (used only when the sketch is
// not in the safe area), `end` the answer-only view from the existing solver.
export function startFarReveal({ plan, guess, sketchView, end, strip, ink, onSettled }) {
  clearFarReveal();
  state.revealView = null;
  state.revealArrival = null;
  state.vYaw = state.vPitch = state.autoSpin = 0;
  if (!pointInSafeArea(guess, strip) && sketchView) {
    state.yaw = sketchView.yaw; state.pitch = sketchView.pitch;
    state.dist = state.targetDist = sketchView.dist;
  }
  buildTrail(ink);
  drawTrail(plan.path, 0);
  flight = {
    plan, strip, end, onSettled, phase: 'hold', elapsed: 0,
    startDist: state.dist,
    peakDist: flightPeakZoom(state.dist, state.maxDist, plan.distanceKm),
  };
  watchInput();
}

// Per-frame driver, called from the main loop before camera damping.
export function updateFarReveal(dt) {
  const f = flight;
  if (!f) return;
  f.elapsed += dt * 1000;
  if (f.phase === 'hold') {
    if (f.elapsed < HOLD_MS) return;
    f.elapsed -= HOLD_MS;
    if (f.plan.reducedMotion) {
      // No flight: cut to the answer frame with the whole trail, then wait the
      // short fade window before the draw-in is released.
      state.yaw = f.end.yaw; state.pitch = f.end.pitch; state.dist = state.targetDist = f.end.dist;
      drawTrail(f.plan.path, 1);
      f.phase = 'fade';
      return;
    }
    f.phase = 'fly';
    f.startDist = state.dist;
    f.peakDist = flightPeakZoom(state.dist, state.maxDist, f.plan.distanceKm);
  }
  if (f.phase === 'fade') {
    if (f.elapsed >= f.plan.fadeMs) settle();
    return;
  }
  const raw = Math.min(1, f.elapsed / f.plan.flightMs);
  const u = easeInOutCubic(raw);
  const p = f.plan.path.at(u);
  const dist = flightZoomAt(u, f.startDist, f.peakDist, f.end.dist);
  const view = solvePointCenteredFraming({
    point: { x: p[0], y: p[1], z: p[2] }, dist,
    safeTop: f.strip.safeTop, safeBottom: f.strip.safeBottom,
    viewW: state.viewW, viewH: state.viewH, fov: FOV, deg: DEG,
    pitchLimit: PITCH_LIMIT, sceneMinDist: SCENE_MIN_DIST,
    currentYaw: state.yaw, currentPitch: state.pitch,
  });
  state.yaw = view.yaw; state.pitch = view.pitch;
  state.dist = state.targetDist = view.dist;
  drawTrail(f.plan.path, u);
  if (raw >= 1) settle();
}
