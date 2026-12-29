import test from 'node:test';
import assert from 'node:assert/strict';
import { runRoute } from './fixtures/surface-route-harness.mjs';

// Stage 1 (design ruling section 2, steps 2-5 and 8), run on the same
// scripted route as the step-0 equivalence test. Stage 1 shipped behind
// ?zoom=2 and became the default on 2026-12-29; the pre-stage-1 half of
// the proof lives in zoom-step0-equivalence.test.mjs, whose GOLDEN counts
// now bind the ?zoom=0 escape hatch. Here stage 1 is on (explicitly via
// ?zoom=2 and by default with no param), so the counts are expected to
// move in the specific ways the steps predict, and no further.
test('zoom=2: same windows and uploads, warm fetches survive, one less bundle, centre fade fires', async () => {
  const { counts } = await runRoute({ trace: false, bust: 's1-counts', search: '?zoom=2' });
  assert.deepEqual(counts.windowZs, [7, 9, 10, 10], 'the route builds the same windows as the shipped build');
  assert.equal(counts.windowBuilds, 4);
  assert.equal(counts.uploadSubmits, 97, 'uploads are unchanged: no tile is drawn twice or dropped');
  // Step 2: the z8 warm rung is no longer aborted on every enqueue, so
  // more of its fetches start and land in the LRU (381 shipped, 399 here,
  // all 18 extra on the warmed z8 rung).
  assert.ok(counts.tileFetches > 381, `warm fetches survive (got ${counts.tileFetches})`);
  assert.equal(counts.lruSize, counts.tileFetches, 'every started fetch landed in the LRU, none aborted mid-flight');
  // Step 4: centre tiles are excluded from the bundle, so the z7 window's
  // bundle shrinks and the z9 window needs none at all.
  assert.ok(counts.bundleRequests < 2, `fewer bundle requests (got ${counts.bundleRequests})`);
});

test('zoom=2 with trace on: the centre threshold starts a crossfade before a third of the window lands', async () => {
  const { events } = await runRoute({ trace: true, bust: 's1-trace', search: '?zoom=2&trace=1' });
  const centre = events.filter((e) => e.type === 'fade-start' && e.data.reason === 'centre');
  assert.ok(centre.length >= 1, 'at least one window started its fade on the centre tiles alone');
  const builds = events.filter((e) => e.type === 'window-build').map((e) => e.data.z);
  assert.deepEqual(builds, [7, 9, 10, 10]);
});

test('default (no param): the route reproduces the stage-1 flag-on counts exactly', async () => {
  const { counts, events } = await runRoute({ trace: true, bust: 's1-default', search: '?trace=1' });
  // The flag-on numbers recorded in REPORT-ZOOM-STAGE1.md: same windows
  // and uploads as the shipped build, 399 fetches (381 plus the 18 warmed
  // z8 fetches that now complete into the LRU), 1 bundle request.
  assert.deepEqual(
    { windowBuilds: counts.windowBuilds, windowZs: counts.windowZs, tileFetches: counts.tileFetches, bundleRequests: counts.bundleRequests, uploadSubmits: counts.uploadSubmits },
    { windowBuilds: 4, windowZs: [7, 9, 10, 10], tileFetches: 399, bundleRequests: 1, uploadSubmits: 97 },
  );
  const centre = events.filter((e) => e.type === 'fade-start' && e.data.reason === 'centre');
  assert.equal(centre.length, 1, 'one centre fade, as in the flag-on probe');
});

test('zoom=2 alone does not enable the trace', async () => {
  const { events } = await runRoute({ trace: false, bust: 's1-notrace', search: '?zoom=2' });
  assert.equal(events.length, 0, 'the trace stays off unless ?trace=1 is present');
});
