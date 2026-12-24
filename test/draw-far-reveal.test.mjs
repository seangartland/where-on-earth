import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FAR_REVEAL_KM, HOLD_MS, REDUCED_FADE_MS, easeInOutCubic, flightDurationMs, flightPath, flightPeakZoom, flightZoomAt,
  planReveal, projectedLongestSide, sizeGuardTrips, trailPoints,
} from '../src/game/draw-far-reveal.js';
import { lonLatToGlobeVector } from '../src/game/draw-geometry.js';

const DEG = Math.PI / 180;
const A = [1, 0, 0];
const B = [0, 0, 1];
const sepDeg = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / DEG;
const base = { guessCentroid: A, answerCentroid: B, safeWidthPx: 390 };

test('far treatment starts at exactly 2,000 km and not just below it', () => {
  assert.equal(FAR_REVEAL_KM, 2000);
  assert.equal(planReveal({ ...base, distanceKm: 2000 }).kind, 'far');
  assert.equal(planReveal({ ...base, distanceKm: 2000 }).reason, 'distance');
  assert.equal(planReveal({ ...base, distanceKm: 1999.99 }).kind, 'near');
  assert.equal(planReveal({ ...base, distanceKm: 0 }).kind, 'near');
  assert.equal(planReveal({ ...base, distanceKm: 11688 }).kind, 'far');
});

test('size guard sends a small answer to the far treatment below 2,000 km', () => {
  const safeWidthPx = 400;
  assert.equal(sizeGuardTrips(99.9, safeWidthPx), true);
  assert.equal(sizeGuardTrips(100, safeWidthPx), false, 'exactly 25 percent passes');
  assert.equal(sizeGuardTrips(180, safeWidthPx), false);
  const small = planReveal({ ...base, safeWidthPx, distanceKm: 1000, sizeProbe: () => 60 });
  assert.equal(small.kind, 'far');
  assert.equal(small.reason, 'size-guard');
  assert.equal(planReveal({ ...base, safeWidthPx, distanceKm: 1000, sizeProbe: () => 150 }).kind, 'near');
});

test('the size probe is only consulted below the distance threshold', () => {
  let calls = 0;
  const sizeProbe = () => { calls += 1; return 500; };
  planReveal({ ...base, distanceKm: 2500, sizeProbe });
  assert.equal(calls, 0);
  planReveal({ ...base, distanceKm: 500, sizeProbe });
  assert.equal(calls, 1);
});

test('an outline with no facing points trips the guard; far-side points are ignored', () => {
  assert.equal(projectedLongestSide([{ x: 0, y: 0, facing: false }]), 0);
  assert.equal(sizeGuardTrips(projectedLongestSide([]), 390), true);
  const side = projectedLongestSide([
    { x: 10, y: 20, facing: true }, { x: 70, y: 50, facing: true }, { x: 900, y: 900, facing: false },
  ]);
  assert.equal(side, 60);
});

test('flight duration is clamp(700 + 500 * d / 20000, 700, 1200) ms', () => {
  assert.equal(flightDurationMs(0), 700);
  assert.equal(flightDurationMs(2000), 750);
  assert.equal(flightDurationMs(10000), 950);
  assert.equal(flightDurationMs(20000), 1200);
  assert.equal(flightDurationMs(40000), 1200);
  // Cook Inlet round: 11,688 km comes out at about 990 ms.
  assert.ok(Math.abs(flightDurationMs(11688) - 992.2) < 0.01);
  assert.equal(Math.round(flightDurationMs(11688)), 992);
});

test('peak zoom-out lerps to the whole globe by 8,000 km', () => {
  assert.equal(flightPeakZoom(2, 4.5, 0), 2);
  assert.equal(flightPeakZoom(2, 4.5, 4000), 3.25);
  assert.equal(flightPeakZoom(2, 4.5, 8000), 4.5);
  assert.equal(flightPeakZoom(2, 4.5, 11688), 4.5);
});

test('flight zoom starts and ends at the given zooms and peaks at the midpoint', () => {
  assert.equal(flightZoomAt(0, 2, 4.5, 1.6), 2);
  assert.ok(Math.abs(flightZoomAt(1, 2, 4.5, 1.6) - 1.6) < 1e-9);
  assert.ok(Math.abs(flightZoomAt(0.5, 2, 4.5, 1.6) - 4.5) < 1e-9);
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
});

test('reduced motion selects a crossfade with no flight; normal motion selects the flight', () => {
  const still = planReveal({ ...base, distanceKm: 11688, reducedMotion: true });
  assert.equal(still.kind, 'far');
  assert.equal(still.flightMs, 0);
  assert.equal(still.fadeMs, REDUCED_FADE_MS);
  assert.equal(still.reducedMotion, true);
  assert.equal(still.holdMs, HOLD_MS);
  const moving = planReveal({ ...base, distanceKm: 11688, reducedMotion: false });
  assert.equal(moving.flightMs, flightDurationMs(11688));
  assert.equal(moving.fadeMs, 0);
  assert.equal(moving.reducedMotion, false);
  // The near case ignores reduced motion: it is today's single frame either way.
  assert.equal(planReveal({ ...base, distanceKm: 100, reducedMotion: true }).kind, 'near');
});

test('the route follows the great circle and ends exactly on the answer', () => {
  const path = flightPath(A, B);
  assert.equal(path.viaPole, false);
  const mid = path.at(0.5);
  assert.ok(Math.abs(sepDeg(mid, A) - 45) < 1e-6);
  assert.ok(Math.abs(sepDeg(mid, B) - 45) < 1e-6);
  assert.deepEqual(path.at(0).map((v) => Math.round(v * 1e9) / 1e9), A);
  assert.ok(sepDeg(path.at(1), B) < 1e-6);
});

test('past 179 degrees the route goes over the pole nearer the answer', () => {
  const a = lonLatToGlobeVector([0, 5]);
  const north = lonLatToGlobeVector([180, -4]); // 171 deg apart: still the plain circle
  assert.equal(flightPath(a, north).viaPole, false);
  // A sketch just south of the equator has its antipode just north of it.
  const aSouth = lonLatToGlobeVector([0, -5]);
  const nearNorth = [-aSouth[0], -aSouth[1] + 0.0001, -aSouth[2]];
  const length = Math.hypot(...nearNorth);
  const answerN = nearNorth.map((v) => v / length);
  const viaN = flightPath(aSouth, answerN);
  assert.equal(viaN.viaPole, true);
  assert.ok(sepDeg(viaN.at(0.5), [0, 1, 0]) < 10, 'answer in the north routes over the north pole');
  const answerS = [-a[0], -a[1] - 0.0001, -a[2]];
  const lenS = Math.hypot(...answerS);
  const viaS = flightPath(a, answerS.map((v) => v / lenS));
  assert.equal(viaS.viaPole, true);
  assert.ok(sepDeg(viaS.at(0.5), [0, -1, 0]) < 10, 'answer in the south routes over the south pole');
  assert.ok(sepDeg(viaS.at(1), answerS.map((v) => v / lenS)) < 1e-6);
});

test('the trail grows from the sketch centroid and its head tracks progress', () => {
  const path = flightPath(A, B);
  const early = trailPoints(path, 0.25);
  const full = trailPoints(path, 1);
  assert.ok(sepDeg(early[0], A) < 1e-9);
  assert.ok(sepDeg(early[early.length - 1], path.at(0.25)) < 1e-6);
  assert.ok(sepDeg(full[full.length - 1], B) < 1e-6);
  assert.ok(full.length > early.length);
  assert.equal(trailPoints(path, 0).length, 2, 'zero progress is one degenerate segment');
});

test('Sketch alone is wired to the far reveal; Pin and the solvers are untouched', () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.match(read('../src/modes/draw-mode.js'), /planReveal\(/);
  assert.doesNotMatch(read('../src/globe/pin.js'), /draw-far-reveal|reveal-flight/);
  assert.doesNotMatch(read('../src/game/draw-reveal-framing.js'), /draw-far-reveal/);
  assert.doesNotMatch(read('../src/globe/reveal-framing.js'), /draw-far-reveal/);
  assert.doesNotMatch(read('../src/game/draw-scoring.js'), /draw-far-reveal/);
});
