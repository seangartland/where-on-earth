import test from 'node:test';
import assert from 'node:assert/strict';
import { runRoute } from './fixtures/surface-route-harness.mjs';

// Step 9 (design ruling section 2, step 9; Astra's pick for the next
// step, Sean 2026-12-29): behind ?zoom=3, a window fading in over a
// ready parent that covers it crossfades in INSET_FADE_FAST_S (0.15 s)
// instead of INSET_FADE_S (0.25 s). The harness clock runs at a fixed
// 60 fps, so a stock fade measures 250 ms from fade-start to fade-end
// and a trimmed one 133 ms (the first increment lands in the frame that
// starts the fade). The route is the step-0 route: dive z7, z9, z10,
// out and back in to a second z10 window.

// Per-gen fade durations from the trace marks: first fade-start of the
// gen to the fade-end that settles it at mix 1.
function fadesByGen(events) {
  const starts = new Map();
  const out = new Map();
  for (const e of events) {
    if (e.type === 'fade-start' && !starts.has(e.data.gen)) starts.set(e.data.gen, e.t);
    if (e.type === 'fade-end' && e.data.mix === 1 && starts.has(e.data.gen)) {
      out.set(e.data.gen, { durMs: Math.round(e.t - starts.get(e.data.gen)), fast: !!e.data.fast });
      starts.delete(e.data.gen);
    }
  }
  return out;
}

test('zoom=3: fetch behaviour is identical to the stage 1 default, the fade changes no counts', async () => {
  const { counts } = await runRoute({ trace: false, bust: 's9-counts', search: '?zoom=3' });
  assert.deepEqual(
    { windowBuilds: counts.windowBuilds, windowZs: counts.windowZs, tileFetches: counts.tileFetches, bundleRequests: counts.bundleRequests, uploadSubmits: counts.uploadSubmits },
    { windowBuilds: 4, windowZs: [7, 9, 10, 10], tileFetches: 399, bundleRequests: 1, uploadSubmits: 97 },
    'same windows, fetches, bundles and uploads as the default route in zoom-stage1-route.test.mjs',
  );
});

test('zoom=3 with trace on: only the parent-covered fade trims, the rest stay at the stock 250 ms', async () => {
  const { events } = await runRoute({ trace: true, bust: 's9-trace', search: '?zoom=3&trace=1' });
  const fades = fadesByGen(events);
  assert.deepEqual([...fades.keys()].sort(), [1, 2, 3, 4], 'all four windows complete a fade');
  // Gen 3 (z10) fades in over the settled z9 parent, which covers it:
  // the one trim on this route.
  assert.equal(fades.get(3).fast, true, 'the z10 window over its z9 parent takes the fast fade');
  assert.ok(fades.get(3).durMs < 200, `trimmed fade reaches full opacity sooner (got ${fades.get(3).durMs} ms of harness time)`);
  // Gen 1 has no parent at all; gen 2's parent (z7) is itself still
  // fading in when the z9 fade starts; gen 4's predecessor is a same-rung
  // z10 window that does not cover its visible span. None may trim.
  for (const gen of [1, 2, 4]) {
    assert.equal(fades.get(gen).fast, false, `gen ${gen} keeps the stock fade`);
    assert.equal(fades.get(gen).durMs, 250, `gen ${gen} fades in the stock 250 ms`);
  }
});

test('default (no param) with trace on: no fade trims, every fade is the stock 250 ms', async () => {
  const { events } = await runRoute({ trace: true, bust: 's9-off', search: '?trace=1' });
  const fades = fadesByGen(events);
  assert.deepEqual([...fades.keys()].sort(), [1, 2, 3, 4]);
  for (const [gen, f] of fades) {
    assert.equal(f.fast, false, `gen ${gen} does not trim with the flag off`);
    assert.equal(f.durMs, 250, `gen ${gen} fades in the stock 250 ms`);
  }
});
