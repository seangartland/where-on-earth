import test from 'node:test';
import assert from 'node:assert/strict';
import { runRoute } from './fixtures/surface-route-harness.mjs';

// Design ruling section 2: "A test asserts identical window-build /
// tile-fetch / upload-submit counts on a scripted route with the flag off."
//
// GOLDEN was captured by running this exact route (fixtures/
// surface-route-harness.mjs: dive z7->z10, hold, out, back in, settle; 250
// frames) against src/ at commit 5b27cde BEFORE any step-0 change. The same
// numbers must come out with the step-0 instrumentation present, with
// ?trace=1 off (the shipped path) and with it on (no behaviour change either).
//
// Since 2026-12-29 stage 1 is the default, so the pre-stage-1 behaviour
// these counts describe is selected by the ?zoom=0 escape hatch; every run
// below pins it. The default path's counts live in zoom-stage1-route.test.mjs.
const GOLDEN = { windowBuilds: 4, windowZs: [7, 9, 10, 10], tileFetches: 381, bundleRequests: 2, uploadSubmits: 97 };

const pick = (c) => ({ windowBuilds: c.windowBuilds, windowZs: c.windowZs, tileFetches: c.tileFetches, bundleRequests: c.bundleRequests, uploadSubmits: c.uploadSubmits });

test('escape hatch ?zoom=0: window-build, tile-fetch and upload-submit counts equal the pre-change golden, and nothing is traced', async () => {
  const { counts, events } = await runRoute({ trace: false, bust: 'off', search: '?zoom=0' });
  assert.deepEqual(pick(counts), GOLDEN);
  assert.equal(events.length, 0, 'no trace record of any kind is written with the trace off');
});

test('escape hatch with trace on: same counts, and the trace agrees with the independent counters', async () => {
  const { counts, events } = await runRoute({ trace: true, bust: 'on', search: '?zoom=0&trace=1' });
  assert.deepEqual(pick(counts), GOLDEN, 'recording must not change behaviour');
  const n = (type, phase) => events.filter((e) => e.type === type && (!phase || e.phase === phase)).length;
  assert.equal(n('window-build'), GOLDEN.windowBuilds);
  assert.equal(n('tile-fetch', 'start'), GOLDEN.tileFetches);
  assert.equal(n('upload-submit'), GOLDEN.uploadSubmits);
});

test('escape hatch, trace on: one frame record per frame with the spec fields', async () => {
  const { events } = await runRoute({ trace: true, bust: 'fields', search: '?zoom=0&trace=1' });
  const frames = events.filter((e) => e.type === 'frame');
  assert.equal(frames.length, 250, 'the route is 250 frames');
  const f = frames[100].data;
  for (const key of ['id', 'raf', 'interval', 'dist', 'targetDist', 'top', 'under', 'mixA', 'mixB', 'uploads', 'uploadMs', 'inflight', 'queue', 'uploadsWaiting', 'nativeShare', 'nativeWeighted']) {
    assert.ok(key in f, `frame record has ${key}`);
  }
  assert.ok('gen' in f.top && 'z' in f.top && 'ready' in f.top);
  assert.equal(frames[0].data.interval, null, 'no previous frame, no interval');
  assert.ok(frames[1].data.interval > 0);
  const uploadsInFrames = frames.reduce((s, e) => s + e.data.uploads, 0);
  assert.equal(uploadsInFrames, GOLDEN.uploadSubmits, 'every upload is attributed to exactly one frame');
  assert.ok(frames.every((e) => e.data.uploadMs.length === e.data.uploads), 'one copyTextureToTexture timing per upload');
  assert.ok(frames.every((e) => e.data.nativeShare >= 0 && e.data.nativeShare <= 1));
});

test('escape hatch, trace on: each uploaded tile gets a first-drawn mark on or after its upload frame', async () => {
  const { events } = await runRoute({ trace: true, bust: 'drawn', search: '?zoom=0&trace=1' });
  const drawn = events.filter((e) => e.type === 'first-drawn').map((e) => e.data);
  const never = events.filter((e) => e.type === 'never-drawn').length;
  assert.equal(drawn.length + never, GOLDEN.uploadSubmits, 'every upload is either first-drawn or marked never-drawn');
  assert.ok(drawn.length > 0);
  assert.ok(drawn.every((d) => d.frame >= d.uploadFrame && d.lagFrames === d.frame - d.uploadFrame && d.mix > 0));
  assert.equal(new Set(drawn.map((d) => `${d.gen}/${d.src}/${d.uploadFrame}`)).size, drawn.length, 'one mark per upload');
});

test('escape hatch, trace on: bundle outcomes carry member count versus expected', async () => {
  const { events } = await runRoute({ trace: true, bust: 'bundle', search: '?zoom=0&trace=1' });
  const fails = events.filter((e) => e.type === 'bundle-failure');
  assert.equal(fails.length, 2, 'the harness answers every bundle POST with HTTP 503');
  for (const e of fails) {
    assert.ok(e.data.expected > 0);
    assert.equal(e.data.memberCount, null, 'an HTTP error carries no parseable members');
    assert.match(e.data.reason, /HTTP 503/);
  }
});

test('escape hatch, trace on: the return from renewed demand is timed and sharpness is scored separately', async () => {
  const { events } = await runRoute({ trace: true, bust: 'return', search: '?zoom=0&trace=1' });
  const demand = events.filter((e) => e.type === 'demand-renewed');
  assert.equal(demand.length, 1, 'one out-and-in in the route');
  assert.equal(demand[0].data.from, 'out');
  assert.ok(demand[0].data.returnFromDist > demand[0].data.targetDist);
  const sharp = events.filter((e) => e.type === 'sharp-reached' && e.data.epoch.type === 'demand');
  assert.ok(sharp.length <= 1);
  for (const e of sharp) assert.ok(e.data.sinceEpochMs >= 0);
});
