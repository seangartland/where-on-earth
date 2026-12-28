import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

globalThis.window = globalThis;
globalThis.location = { search: '?trace=1' };

const { nativeFraction, gestureStart, gestureEnd, noteUpload, recordFrame, resetFrameTrace, WHEEL_IDLE_MS } = await import('../src/globe/zoom-frame-trace.js');
const trace = () => globalThis.window.__woeTrace;
const marks = (type) => trace().dump().filter((e) => e.type === type).map((e) => e.data);
const fresh = () => { trace().clear(); resetFrameTrace(); };

// A fake buffer pair as recordInsetFrame would snapshot it.
const mkBuf = (gen, z) => ({ win: { gen, z, ready: true } });
const side = (buf, mix, tiles = []) => ({ buf, gen: buf.win.gen, z: buf.win.z, ready: true, mix, tiles });
const snap = (over) => ({ rafT: 0, dist: 1.1, targetDist: 1.1, top: null, under: null, mixA: 0, mixB: 0, inflight: 0, queue: 0, uploadsWaiting: 0, ...over });

test('native fraction counts visible k===0 state===2 tiles, weighted by the top mix', () => {
  const tiles = [
    { visible: true, k: 0, state: 2 }, { visible: true, k: 0, state: 2 }, { visible: true, k: 1, state: 2 },
    { visible: true, k: 0, state: 1 }, { visible: false, k: 0, state: 2 },
  ];
  const r = nativeFraction(tiles, 0.5);
  assert.equal(r.visible, 4);
  assert.equal(r.native, 2);
  assert.equal(r.share, 0.5);
  assert.equal(r.weighted, 0.25);
  assert.deepEqual(nativeFraction(null, 1), { visible: 0, native: 0, share: 0, weighted: 0 });
});

test('pinch gesture-start and gesture-end are recorded once each', () => {
  fresh();
  gestureStart('pinch', { dist: 2 });
  gestureStart('pinch', { dist: 2 }); // already active
  gestureEnd('pinch', { dist: 1.5 });
  gestureEnd('pinch', {}); // already ended
  assert.equal(marks('gesture-start').length, 1);
  assert.equal(marks('gesture-end').length, 1);
  assert.equal(marks('gesture-start')[0].kind, 'pinch');
});

test('a wheel run is one gesture, ended by the first frame after the idle gap', async () => {
  fresh();
  gestureStart('wheel', {}); gestureStart('wheel', {}); gestureStart('wheel', {});
  recordFrame(snap({ rafT: 1 }));
  assert.equal(marks('gesture-start').length, 1);
  assert.equal(marks('gesture-end').length, 0, 'still inside the idle window');
  await new Promise((r) => setTimeout(r, WHEEL_IDLE_MS + 40));
  recordFrame(snap({ rafT: 2 }));
  assert.equal(marks('gesture-end').length, 1);
  assert.equal(marks('gesture-end')[0].kind, 'wheel');
});

test('first-drawn waits for the buffer mix to go above zero; first-new-detail and sharp-reached are separate marks', () => {
  fresh();
  const old = mkBuf(1, 7); const next = mkBuf(2, 9);
  gestureStart('pinch', {});
  // frame 1: the z7 window is what is drawn; z9 fills while hidden (mix 0)
  recordFrame(snap({ rafT: 1, targetDist: 1.01, top: side(old, 1, []), under: side(next, 0, []), mixB: 1 }));
  noteUpload({ src: 's/9/1/1', ms: 0.4, buf: next, gen: 2, z: 9, k: 0, visible: true });
  recordFrame(snap({ rafT: 2, targetDist: 1.01, top: side(old, 1, []), under: side(next, 0, []), mixB: 1 }));
  assert.equal(marks('first-drawn').length, 0, 'uploaded into a hidden buffer: not drawn yet');
  // frame 3: z9 is now the top buffer with mix > 0
  const tiles = [{ visible: true, k: 0, state: 2 }];
  recordFrame(snap({ rafT: 3, targetDist: 1.01, top: side(next, 0.4, tiles), under: side(old, 1, []), mixB: 0.4 }));
  const d = marks('first-drawn');
  assert.equal(d.length, 1);
  assert.equal(d[0].uploadFrame, 2);
  assert.equal(d[0].frame, 3);
  assert.equal(d[0].lagFrames, 1);
  const detail = marks('first-new-detail');
  assert.equal(detail.length, 1, 'first native tile finer than what was drawn at gesture start');
  assert.equal(detail[0].z, 9);
  assert.equal(detail[0].baseZ, 7);
  assert.equal(marks('sharp-reached').length, 0, 'mix 0.4 is not final sharpness');
  recordFrame(snap({ rafT: 4, targetDist: 1.01, top: side(next, 1, tiles), under: side(old, 0, []), mixB: 1 }));
  assert.equal(marks('sharp-reached').length, 1);
});

test('renewed demand after an outward leg records the return timing fields', () => {
  fresh();
  const buf = mkBuf(5, 9);
  const top = side(buf, 1, [{ visible: true, k: 0, state: 2 }]);
  const run = (rafT, targetDist) => recordFrame(snap({ rafT, targetDist, top, mixB: 1 }));
  run(1, 1.01); run(2, 1.2); run(3, 1.4); // out
  run(4, 1.3); // renewed demand, back in
  const dm = marks('demand-renewed');
  assert.equal(dm.length, 1);
  assert.equal(dm[0].from, 'out');
  assert.equal(dm[0].returnFromDist, 1.4);
  assert.equal(dm[0].targetDist, 1.3);
});

test('disabled: every entry point is a no-op', async () => {
  globalThis.location = { search: '' };
  fresh();
  gestureStart('pinch', {}); gestureEnd('pinch', {});
  noteUpload({ src: 'x', ms: 1, buf: {}, gen: 1, z: 1, k: 0, visible: true });
  recordFrame(snap({ rafT: 1 }));
  assert.deepEqual(trace().dump(), []);
  globalThis.location = { search: '?trace=1' };
});

test('the new module is a leaf, and the call sites are wired', async () => {
  const src = await readFile(new URL('../src/globe/zoom-frame-trace.js', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['./zoom-trace.js'], 'zoom-frame-trace.js may import only zoom-trace.js (no import cycle)');
  assert.doesNotMatch(src, /import\(/, 'no dynamic imports either');
  const pin = await readFile(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  assert.match(pin, /gestureStart\('pinch'/);
  assert.match(pin, /gestureStart\('wheel'/);
  assert.match(pin, /gestureEnd\('pinch'/);
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /recordInsetFrame\(rafT\)/);
});
