// Zoom stage 1, step 0 (ANSWER-OPUS-ZOOM-DESIGN.md section 3): per-frame
// trace records, first-drawn marks, the native-fraction proxy, gesture
// start/end and the timing fields Astra asked for. TRACE ONLY.
//
// Leaf module: imports zoom-trace.js and nothing else, so it cannot add an
// import cycle (the deploy versioner fails on cycles, dynamic imports
// included). surface.js builds a plain snapshot of its own state and hands it
// here; this module never reads surface.js, state.js or the DOM.
//
// Every export returns immediately unless ?trace=1 is present, and none of
// them returns a value any caller branches on: they add records, they make no
// decisions. With the flag off the shipped behaviour is untouched.
import { traceMark, traceEnabled } from './zoom-trace.js';

// A wheel has no "up" event: the gesture ends after this long with no notch.
export const WHEEL_IDLE_MS = 150;
// targetDist unchanged for this long, then moving inward again, counts as
// renewed demand even without a preceding outward leg (a pause, then zoom in).
export const DEMAND_IDLE_MS = 500;
// Share of visible tiles native at the wanted rung that counts as "sharp".
export const SHARP_SHARE = 0.99;
const PENDING_CAP = 512;

let frameId = 0;
let lastRaf = null;
let uploadsThisFrame = [];
let pending = []; // uploaded tiles waiting for a render with their buffer mix > 0
const gestures = new Map(); // kind -> { id, t0, lastEventT }
let nextGestureId = 1;
let gestureOrder = []; // ids of active gestures, oldest first
let epoch = null; // the gesture/demand the detail and sharpness marks are scored against
let prevTarget = null;
let lastTargetMoveT = -Infinity;
let outPeak = null; // largest targetDist seen on the current outward leg
let outStartT = null;
let lastDir = 0; // -1 zooming in (targetDist falling), +1 zooming out
let nextDemandId = 1;

function resetState() {
  frameId = 0; lastRaf = null; uploadsThisFrame = []; pending = [];
  gestures.clear(); nextGestureId = 1; gestureOrder = [];
  epoch = null; prevTarget = null; lastTargetMoveT = -Infinity;
  outPeak = null; outStartT = null; lastDir = 0; nextDemandId = 1;
}
// Tests run several routes in one process.
export function resetFrameTrace() { resetState(); }

// Share of the top window's visible tiles that are native (k === 0) and done
// (state === 2), and that share weighted by the top buffer's mix. A proxy for
// per-pixel coverage, which is the release instrument and not stage 1's.
export function nativeFraction(tiles, topMix) {
  let visible = 0; let native = 0;
  if (tiles) {
    for (const t of tiles) {
      if (!t.visible) continue;
      visible++;
      if (t.k === 0 && t.state === 2) native++;
    }
  }
  const share = visible ? native / visible : 0;
  return { visible, native, share, weighted: share * (topMix || 0) };
}

function activeGesture() {
  return gestureOrder.length ? gestureOrder[0] : null;
}

// Pinch: call when the second pointer goes down. Wheel: call on every notch;
// only the first of a run starts a gesture, recordFrame ends it on idle.
export function gestureStart(kind, info) {
  if (!traceEnabled()) return;
  if (gestures.has(kind)) { if (kind === 'wheel') gestures.get(kind).lastEventT = performance.now(); return; }
  const t0 = performance.now();
  const g = { id: nextGestureId++, kind, t0, lastEventT: t0 };
  gestures.set(kind, g);
  gestureOrder.push(g.id);
  // baseZ (what was already on screen) is filled in by the next recordFrame,
  // which is the first place a snapshot of the drawn windows is available.
  epoch = { type: 'gesture', id: g.id, kind, t0, baseZ: null, newDetailSeen: false, sharpSeen: false };
  traceMark('gesture-start', { gesture: g.id, kind, ...info });
}

// Pinch: call when the pointer count falls below two.
export function gestureEnd(kind, info) {
  if (!traceEnabled()) return;
  const g = gestures.get(kind);
  if (!g) return;
  gestures.delete(kind);
  gestureOrder = gestureOrder.filter((id) => id !== g.id);
  traceMark('gesture-end', { gesture: g.id, kind, durationMs: performance.now() - g.t0, ...info });
}

// Called from pumpInsetUploads right after copyTextureToTexture returned.
// `ms` is the CPU time that call took (the submit; not GPU completion).
export function noteUpload(u) {
  if (!traceEnabled()) return;
  uploadsThisFrame.push({ src: u.src, ms: u.ms });
  if (pending.length >= PENDING_CAP) pending.shift();
  pending.push({ ...u, uploadFrame: frameId + 1 });
}

function bufMix(snapshot, buf) {
  if (snapshot.top && snapshot.top.buf === buf) return snapshot.top.mix;
  if (snapshot.under && snapshot.under.buf === buf) return snapshot.under.mix;
  return 0;
}

function drawnZ(snapshot) {
  let z = 0;
  for (const side of [snapshot.top, snapshot.under]) {
    if (side && side.mix > 0 && side.ready && side.z > z) z = side.z;
  }
  return z;
}

function detectDemand(snapshot, t) {
  const target = snapshot.targetDist;
  if (target == null) return null;
  let renewed = null;
  if (prevTarget != null && target !== prevTarget) {
    const dir = target < prevTarget ? -1 : 1;
    if (dir === 1) {
      if (lastDir !== 1) { outPeak = prevTarget; outStartT = t; }
      outPeak = Math.max(outPeak ?? target, target);
    } else if (lastDir === 1) {
      renewed = { from: 'out', returnFromDist: outPeak, outMs: outStartT == null ? null : t - outStartT };
    } else if (t - lastTargetMoveT > DEMAND_IDLE_MS && lastTargetMoveT > -Infinity) {
      renewed = { from: 'idle', idleMs: t - lastTargetMoveT };
    }
    lastDir = dir;
    lastTargetMoveT = t;
  }
  prevTarget = target;
  if (!renewed) return null;
  return { ...renewed, id: nextDemandId++, t0: t, targetDist: target };
}

// One call per rendered frame, after renderer.render. `snapshot` is built by
// surface.js recordInsetFrame:
//   { rafT, dist, targetDist, top, under, mixA, mixB, inflight, queue,
//     uploadsWaiting }
// where top/under are { buf, gen, z, ready, mix, tiles } or null.
export function recordFrame(snapshot) {
  if (!traceEnabled()) return;
  const now = performance.now();
  frameId++;
  const interval = lastRaf == null ? null : snapshot.rafT - lastRaf;
  lastRaf = snapshot.rafT;

  // wheel gestures end lazily: no notch for WHEEL_IDLE_MS
  const wheel = gestures.get('wheel');
  if (wheel && now - wheel.lastEventT > WHEEL_IDLE_MS) {
    gestures.delete('wheel');
    gestureOrder = gestureOrder.filter((id) => id !== wheel.id);
    traceMark('gesture-end', { gesture: wheel.id, kind: 'wheel', durationMs: wheel.lastEventT - wheel.t0, idleMs: now - wheel.lastEventT });
  }

  // Astra: time returns from renewed demand. A new demand starts a fresh
  // scoring epoch; the existing gesture epoch is superseded by it.
  const demand = detectDemand(snapshot, now);
  if (demand) {
    epoch = { type: 'demand', id: demand.id, kind: demand.from, t0: now, baseZ: null, newDetailSeen: false, sharpSeen: false, gesture: activeGesture() };
    traceMark('demand-renewed', {
      frame: frameId, demand: demand.id, from: demand.from, targetDist: demand.targetDist,
      returnFromDist: demand.returnFromDist ?? null, outMs: demand.outMs ?? null, idleMs: demand.idleMs ?? null,
      gesture: activeGesture(),
    });
  }
  if (epoch && epoch.baseZ === null) epoch.baseZ = drawnZ(snapshot);

  const nf = nativeFraction(snapshot.top && snapshot.top.tiles, snapshot.mixB);
  const uploads = uploadsThisFrame;
  uploadsThisFrame = [];

  // first-drawn: the first frame whose render follows the tile's upload-submit
  // with its buffer's mix above zero. pumpInsetUploads runs inside
  // updateInsets before render, so frameId is the frame that drew it.
  const still = [];
  for (const p of pending) {
    const mix = bufMix(snapshot, p.buf);
    if (mix > 0 && p.buf.win && p.buf.win.gen === p.gen) {
      const sinceEpoch = epoch ? now - epoch.t0 : null;
      traceMark('first-drawn', {
        frame: frameId, uploadFrame: p.uploadFrame, lagFrames: frameId - p.uploadFrame,
        src: p.src, gen: p.gen, z: p.z, k: p.k, native: p.k === 0, visible: p.visible, mix,
        epoch: epoch ? { type: epoch.type, id: epoch.id } : null, sinceEpochMs: sinceEpoch,
        returnTimingMs: epoch && epoch.type === 'demand' ? sinceEpoch : null,
      });
      // Astra: first new useful detail during a dive, scored apart from final
      // sharpness: the first native tile drawn at a rung finer than anything
      // that was drawn when the gesture/demand began.
      if (epoch && !epoch.newDetailSeen && p.k === 0 && p.visible && p.z > (epoch.baseZ ?? 0)) {
        epoch.newDetailSeen = true;
        traceMark('first-new-detail', {
          frame: frameId, epoch: { type: epoch.type, id: epoch.id }, src: p.src, z: p.z, baseZ: epoch.baseZ,
          sinceEpochMs: sinceEpoch, gesture: epoch.gesture ?? activeGesture(),
        });
      }
    } else if (p.buf.win && p.buf.win.gen === p.gen && frameId - p.uploadFrame < 600) {
      still.push(p); // buffer still hidden: keep waiting
    } else {
      traceMark('never-drawn', { src: p.src, gen: p.gen, uploadFrame: p.uploadFrame, frame: frameId });
    }
  }
  pending = still;

  // Final sharpness, separate from first detail: first frame in the epoch with
  // the top window's visible tiles at least SHARP_SHARE native and shown.
  if (epoch && !epoch.sharpSeen && nf.visible > 0 && nf.share >= SHARP_SHARE && snapshot.mixB >= 1) {
    epoch.sharpSeen = true;
    traceMark('sharp-reached', {
      frame: frameId, epoch: { type: epoch.type, id: epoch.id }, z: snapshot.top.z, gen: snapshot.top.gen,
      sinceEpochMs: now - epoch.t0, gesture: epoch.gesture ?? activeGesture(),
    });
  }

  traceMark('frame', {
    id: frameId, raf: snapshot.rafT, interval,
    dist: snapshot.dist, targetDist: snapshot.targetDist,
    top: snapshot.top ? { gen: snapshot.top.gen, z: snapshot.top.z, ready: snapshot.top.ready } : null,
    under: snapshot.under ? { gen: snapshot.under.gen, z: snapshot.under.z, ready: snapshot.under.ready } : null,
    mixA: snapshot.mixA, mixB: snapshot.mixB,
    uploads: uploads.length, uploadMs: uploads.map((u) => u.ms), uploadMsTotal: uploads.reduce((s, u) => s + u.ms, 0),
    inflight: snapshot.inflight, queue: snapshot.queue, uploadsWaiting: snapshot.uploadsWaiting,
    nativeShare: nf.share, nativeWeighted: nf.weighted, nativeVisible: nf.visible, nativeCount: nf.native,
    gesture: activeGesture(), epoch: epoch ? { type: epoch.type, id: epoch.id } : null,
  });
}
