// Drives the real src/globe/surface.js inset pipeline in node through a
// scripted zoom route (in, hold, out, back in), with stubbed fetch, decode
// and renderer, and counts what the pipeline did. Used by the step-0
// equivalence test: with ?trace=1 off, the counts must not change.
import { register } from 'node:module';

register(new URL('./surface-loader-hooks.mjs', import.meta.url));

let clock = 1000;
let installed = false;
const tileBytes = new Uint8Array(1800);

function installGlobals() {
  if (installed) return;
  installed = true;
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true, writable: true });
  const fakeEl = () => ({ style: {}, classList: { add() {}, remove() {} }, getContext: () => ({}), appendChild() {}, remove() {}, addEventListener() {}, removeEventListener() {} });
  globalThis.document = {
    getElementById: () => null,
    createElement: fakeEl,
    // three's ImageLoader asks for an <img>; fire 'load' as soon as src is set
    createElementNS: () => {
      const listeners = {};
      const img = {
        width: 4, height: 2, style: {},
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
        removeEventListener() {},
        set src(v) { this._src = v; queueMicrotask(() => (listeners.load || []).forEach((fn) => fn({}))); },
        get src() { return this._src; },
      };
      return img;
    },
    body: fakeEl(),
    querySelector: () => null,
    addEventListener() {},
  };
  globalThis.requestAnimationFrame = () => 0;
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, connection: undefined }, configurable: true, writable: true });
  globalThis.createImageBitmap = async () => ({ width: 256, height: 256, close() {} });
}

export async function runRoute({ trace, bust, search }) {
  installGlobals();
  clock = 1000;
  globalThis.location = { search: search ?? (trace ? '?trace=1' : '') };
  const counts = { fetchTile: 0, fetchBundle: 0, urls: [] };
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'POST') { counts.fetchBundle++; return { ok: false, status: 503 }; }
    counts.fetchTile++;
    counts.urls.push(String(url));
    return { ok: true, status: 200, blob: async () => new Blob([tileBytes], { type: 'image/jpeg' }) };
  };
  const stub = await import('./surface-scene-stub.mjs');
  stub.rendererCalls.copy = 0;
  stub.rendererCalls.copies.length = 0;
  stub.pointers.clear();
  const { state } = await import('../../src/core/state.js');
  const S = await import(`../../src/globe/surface.js?run=${bust}`);
  const { DEG } = await import('../../src/core/config.js');
  await import('../../src/globe/zoom-trace.js');
  window.__woeTrace?.clear();
  // the step-0 recorder keeps cross-frame state; absent in the pre-change tree
  try { (await import('../../src/globe/zoom-frame-trace.js')).resetFrameTrace(); } catch { /* pre-change tree */ }

  S.initGlobeSurface();
  S.initImagery();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  state.viewH = 800; state.viewW = 400; state.gameMode = 'guess';
  const lat = 36; const lng = -5; // Strait of Gibraltar: coast plus open water
  const phi = (lng + 180) * DEG; const la = lat * DEG;
  const home = { x: -Math.cos(phi) * Math.cos(la), z: Math.sin(phi) * Math.cos(la) };
  const yaw = Math.atan2(-home.x, home.z);
  const pitch = la;

  const frames = [];
  const lerpLog = (a, b, t) => 1 + Math.exp(Math.log(a - 1) + (Math.log(b - 1) - Math.log(a - 1)) * t);
  const FAR = 1.35; const NEAR = 1.0006;
  const seg = (n, from, to, held) => { for (let i = 0; i < n; i++) frames.push({ dist: lerpLog(from, to, n === 1 ? 1 : i / (n - 1)), held }); };
  seg(70, FAR, NEAR, true); // dive, finger down
  seg(40, NEAR, NEAR, false); // hold, settle
  seg(40, NEAR, 1.15, true); // out
  seg(40, 1.15, NEAR, true); // back in
  seg(60, NEAR, NEAR, false); // settle

  const dt = 1 / 60;
  let builds = 0; let lastGen = 0; const zs = [];
  for (const f of frames) {
    clock += dt * 1000;
    state.dist = f.dist; state.targetDist = f.dist;
    if (f.held) stub.pointers.set(1, { x: 0, y: 0 }); else stub.pointers.clear();
    stub.aimCamera(yaw, pitch, f.dist);
    S.updateInsets(dt);
    S.recordInsetFrame?.(clock, dt); // step-0 hook; absent in the pre-change tree
    if (S.inset.gen !== lastGen) { builds += S.inset.gen - lastGen; lastGen = S.inset.gen; zs.push(S.inset.win?.z); }
    await new Promise((r) => setImmediate(r));
  }
  const out = {
    windowBuilds: builds,
    windowZs: zs,
    tileFetches: counts.fetchTile,
    bundleRequests: counts.fetchBundle,
    uploadSubmits: stub.rendererCalls.copy,
    lruSize: S.inset.lru.size,
    urlsHash: counts.urls.length,
  };
  S.releaseSatellite?.();
  return { counts: out, events: window.__woeTrace ? window.__woeTrace.dump() : [], surface: S };
}
