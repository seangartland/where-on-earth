import assert from 'node:assert/strict';
import test from 'node:test';
import { DRAW_EXPLAINER_SEEN_KEY, shouldShowDrawExplainer } from '../src/game/draw-explainer.js';
import { selectDrawTargets } from '../src/game/draw-selection.js';
import { readFileSync } from 'node:fs';
import { angularDistance, globeVectorToLonLat, lonLatToGlobeVector, lonLatToVector, vectorToLonLat } from '../src/game/draw-geometry.js';
import { drawRevealPlan, solveDrawRevealCap, solveGlobeDrawRevealCap } from '../src/game/draw-reveal-framing.js';
import { createAntipodalRevealSequence, startDrawRevealSequence } from '../src/game/draw-reveal-sequence.js';

test('draw sessions contain five diverse targets with no repeated country', () => {
  const targets = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: String(i), source: i < 7 ? 'country' : 'extent', country: i < 7 ? `C${i}` : null, eligible: true, areaKm2: 30000 + i * 10000, boundingCap: { radiusDeg: 10 + i * 3 } }));
  const selected = selectDrawTargets(targets, () => 0.5);
  assert.equal(selected.length, 5);
  assert.equal(selected.filter((x) => x.source === 'country').length, 3);
  assert.equal(new Set(selected.filter((x) => x.country).map((x) => x.country)).size, 3);
});

function mulberry32(seed) {
  return () => {
    let value = (seed += 0x6D2B79F5);
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

test('draw selection excludes cap-less ineligible targets across seeded sessions', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const selected = selectDrawTargets(drawTargets, mulberry32(seed));
    assert.equal(selected.length, 5, `seed ${seed}`);
    assert.ok(selected.every((target) => target.eligible && target.boundingCap), `seed ${seed}`);
  }
});

test('seeded draw sessions contain at most one US state', () => {
  let seed = 1;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let session = 0; session < 500; session++) {
    const selected = selectDrawTargets(drawTargets, random);
    assert.ok(selected.filter((target) => target.source === 'state').length <= 1, `session ${session}`);
    assert.equal(new Set(selected.filter((target) => target.country).map((target) => target.country)).size,
      selected.filter((target) => target.country).length, `session ${session}`);
  }
});

const drawTargets = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url))).targets;
const degreesBetween = (a, b) => angularDistance(a, b) * 180 / Math.PI;

test('regenerated draw targets distinguish the two Georgias without duplicate display names', () => {
  assert.equal(drawTargets.find((target) => target.id === 'country:Georgia')?.name, 'Republic of Georgia');
  assert.equal(drawTargets.find((target) => target.id === 'state:georgia')?.name, 'Georgia, USA');
  assert.equal(new Set(drawTargets.map((target) => target.name)).size, drawTargets.length);
});

test('Afghanistan-adjacent globe strokes frame near the target without the mirrored decode', () => {
  const target = drawTargets.find((candidate) => candidate.name === 'Afghanistan');
  const stroke = [[64, 33], [67, 33], [67, 35], [64, 35]].map(lonLatToGlobeVector);
  const frame = solveDrawRevealCap(target, stroke);
  assert.ok(degreesBetween(frame.center, target.boundingCap.center) < 4, 'frame should remain at Afghanistan, not its mirrored longitude');
  assert.ok(frame.radiusDeg < 25, `unexpected wide reveal: ${frame.radiusDeg}`);
});

test('far drawing frames drawing and truth together when a hemisphere can', () => {
  const target = drawTargets.find((candidate) => candidate.name === 'Afghanistan');
  const stroke = [[-115, 33], [-112, 33], [-112, 35], [-115, 35]].map(lonLatToGlobeVector);
  const frame = solveDrawRevealCap(target, stroke);
  assert.ok(frame.radiusDeg > target.boundingCap.radiusDeg + 25, `should widen past the old give-up rule: ${frame.radiusDeg}`);
  assert.ok(frame.radiusDeg <= 84);
});

test('globe-convention stroke decoding does not mirror Afghanistan across Greenwich', () => {
  const target = drawTargets.find((candidate) => candidate.name === 'Afghanistan');
  const stroke = [[65, 34], [66, 34], [66, 35], [65, 35]].map(lonLatToGlobeVector);
  const frame = solveDrawRevealCap(target, stroke);
  assert.ok(degreesBetween(frame.center, target.boundingCap.center) < 3);
});

const dominicanRepublic = drawTargets.find((candidate) => candidate.name === 'Dominican Republic');
const dominicanStroke = [[-71, 18], [-69, 18], [-69, 20], [-71, 20]].map(lonLatToGlobeVector);

test('real Dominican Republic framing crosses the asset cap into globe space', () => {
  const frame = solveGlobeDrawRevealCap(dominicanRepublic, dominicanStroke);
  const [lon, lat] = globeVectorToLonLat(frame.center);
  assert.ok(Math.abs(lon + 70) < 3, `framed longitude ${lon} should be near Dominican Republic`);
  assert.ok(Math.abs(lat - 19) < 3, `framed latitude ${lat} should be near Dominican Republic`);
  assert.ok(frame.radiusDeg < 25, `unexpected wide reveal: ${frame.radiusDeg}`);
});

test('real Dominican Republic far drawing frames both in one hemisphere', () => {
  const farStroke = [[70, 18], [72, 18], [72, 20], [70, 20]].map(lonLatToGlobeVector);
  const frame = solveGlobeDrawRevealCap(dominicanRepublic, farStroke);
  assert.ok(frame.radiusDeg > dominicanRepublic.boundingCap.radiusDeg + 25);
  assert.ok(frame.radiusDeg <= 84);
});

test('draw reveal decision distinguishes a fit, antipodal sequence, and reduced motion', () => {
  const target = { boundingCap: { center: lonLatToVector([-4, 40]), radiusDeg: 3 } };
  const nearby = [[-3, 40], [-2, 41]].map(lonLatToGlobeVector);
  const antipodal = [[174, -41], [175, -40]].map(lonLatToGlobeVector);
  assert.equal(drawRevealPlan(target, nearby).kind, 'fit');
  assert.equal(drawRevealPlan(target, antipodal).kind, 'antipodal');
  assert.equal(drawRevealPlan(target, antipodal, 4, true).kind, 'reduced-motion');
});

test('antipodal reveal cancellation clears its pending leg and supersedes earlier sequences', () => {
  const timers = [];
  const cleared = [];
  const events = new Map();
  const eventTarget = {
    addEventListener: (name, fn) => events.set(name, fn),
    removeEventListener: (name) => events.delete(name),
  };
  const plan = { targetCap: 'target', wideCap: 'wide', drawingCap: 'drawing' };
  const calls = [];
  const make = () => createAntipodalRevealSequence({
    plan, eventTarget,
    frameCap: (cap, arrived) => { calls.push(cap); if (cap === 'target') arrived(); },
    onTargetArrival: () => calls.push('arrived'),
    setTimer: (fn) => { timers.push(fn); return timers.length; },
    clearTimer: (id) => cleared.push(id),
  });
  make().start();
  make().start();
  assert.deepEqual(calls, ['target', 'arrived', 'target', 'arrived']);
  assert.deepEqual(cleared, [1]);
  events.get('pointerdown')();
  assert.deepEqual(cleared, [1, 2]);
  timers[1]();
  assert.deepEqual(calls, ['target', 'arrived', 'target', 'arrived']);
});

test('a touch before antipodal camera arrival cancels the journey but still delivers the round once', () => {
  const events = new Map();
  const eventTarget = {
    addEventListener: (name, fn) => events.set(name, fn),
    removeEventListener: (name) => events.delete(name),
  };
  const calls = [];
  let arrival = null;
  createAntipodalRevealSequence({
    plan: { targetCap: 'target', wideCap: 'wide', drawingCap: 'drawing' }, eventTarget,
    frameCap: (cap, arrived) => { calls.push(cap); arrival = arrived; },
    onTargetArrival: () => calls.push('round-delivered'),
    setTimer: () => 1, clearTimer: () => {},
  }).start();
  events.get('pointerdown')(); // drag before the camera ever arrives
  assert.deepEqual(calls, ['target', 'round-delivered']);
  arrival(); // a late camera arrival must not deliver the round twice
  assert.deepEqual(calls, ['target', 'round-delivered']);
});

// draw-mode.js persists stroke vectors (globe-local) as lon/lat, and later
// rebuilds globe vectors from stored lon/lat. Each site must use the
// converter matching its direction (geometry frame vs. globe-local frame),
// or the stored longitude comes back mirrored (the Sketch gallery bug).
// These tests read the real converter name out of draw-mode.js's source,
// so reverting a site to the wrong converter fails the test, not just a
// static grep.
const geometryConverters = { vectorToLonLat, globeVectorToLonLat, lonLatToVector, lonLatToGlobeVector };

function converterUsedAt(label, snippet) {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  const pattern = new RegExp(`${snippet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\w+)\\)`);
  const match = source.match(pattern);
  assert.ok(match, `${label}: pattern not found in draw-mode.js`);
  const fn = geometryConverters[match[1]];
  assert.ok(fn, `${label}: unknown converter "${match[1]}"`);
  return fn;
}

test('reveal() persists the drawing with the globe-local decode, not its mirror', () => {
  const portugal = [-8.5, 39.5];
  const globeVector = lonLatToGlobeVector(portugal);
  const convert = converterUsedAt('reveal persistence', 'drawing: stroke.vectors.map(');
  const [lng, lat] = convert(globeVector);
  assert.ok(Math.abs(lng - portugal[0]) < 1, `stored lng ${lng} should land near Portugal, not its mirror`);
  assert.ok(Math.abs(lat - portugal[1]) < 1, `stored lat ${lat} should land near Portugal`);
});

test('the results entry (own chip and round viewer points) keeps the globe-local decode', () => {
  const portugal = [-8.5, 39.5];
  const globeVector = lonLatToGlobeVector(portugal);
  const convert = converterUsedAt('results entry own points', 'points: stroke.vectors.map(');
  const [lng, lat] = convert(globeVector);
  assert.ok(Math.abs(lng - portugal[0]) < 1, `stored lng ${lng} should land near Portugal, not its mirror`);
  assert.ok(Math.abs(lat - portugal[1]) < 1, `stored lat ${lat} should land near Portugal`);
});

test('renderRoundDrawing rebuilds a stored drawing with the globe-local encode', () => {
  const portugal = [-8.5, 39.5];
  const convert = converterUsedAt('renderRoundDrawing rebuild', '(points || []).map(');
  const vector = convert(portugal);
  const [lng, lat] = globeVectorToLonLat(vector);
  assert.ok(Math.abs(lng - portugal[0]) < 1, `round-tripped lng ${lng} should land near Portugal, not its mirror`);
  assert.ok(Math.abs(lat - portugal[1]) < 1, `round-tripped lat ${lat} should land near Portugal`);
});

test('draw explainer shows only until its seen flag is stored', () => {
  const storage = new Map();
  const localStorage = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  assert.equal(shouldShowDrawExplainer(localStorage), true);
  localStorage.setItem(DRAW_EXPLAINER_SEEN_KEY, '1');
  assert.equal(shouldShowDrawExplainer(localStorage), false);
});

test('draw score is prepared at submit and shown after camera arrival and outline completion', () => {
  const events = [];
  let arrive;
  let outlineComplete;
  startDrawRevealSequence({
    calculateScore: () => { events.push('score'); return { total: 500 }; },
    frame: (onArrival) => { events.push('frame'); arrive = onArrival; },
    showTruth: (onComplete) => { events.push('truth'); outlineComplete = onComplete; },
    showScore: (score) => events.push(`show:${score.total}`),
  });
  assert.deepEqual(events, ['score', 'frame']);
  arrive();
  assert.deepEqual(events, ['score', 'frame', 'truth']);
  outlineComplete();
  assert.deepEqual(events, ['score', 'frame', 'truth', 'show:500']);
});

test('draw reveal component lines show displayed scores with explanatory subtitles', () => {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  assert.match(source, /componentLine\('Size', score\.displayed\.size, sizeFact\)/);
  assert.match(source, /componentLine\('Shape', score\.displayed\.shape, `\$\{Math\.round\(score\.shape \* 100\)\}% similarity`\)/);
  assert.match(source, /componentLine\('Location', score\.displayed\.location, `\$\{Math\.round\(score\.raw\.distanceKm\)\.toLocaleString\(\)\} km off center`\)/);
});

// showTruth is a module-local function; extract it from source the way
// test/daily-streak.test.mjs extracts finishStreakForDate, since draw-mode.js
// cannot be imported directly in node (it pulls in the globe/three stack).
// host and vectorToLonLat are showTruth's free variables, supplied here.
function loadShowTruth() {
  const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
  const start = source.indexOf('function showTruth(target, onComplete) {');
  const end = source.indexOf('\n}\n', start) + 2;
  return new Function('host', 'vectorToLonLat', `${source.slice(start, end)}; return showTruth;`);
}

function truthHost() {
  const calls = [];
  return {
    calls,
    host: {
      showSilhouetteOutline: (...args) => calls.push(['silhouette', ...args]),
      showCountryOutline: (...args) => calls.push(['country', ...args]),
      showRegionOutline: (...args) => calls.push(['region', ...args]),
      showExtentOutline: (...args) => calls.push(['extent', ...args]),
    },
  };
}

function quietly(run) {
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args);
  try { run(); } finally { console.warn = original; }
  return warnings;
}

// The reveal outline must be the outline the player was scored on: the
// target's silhouette, for every source kind, never the full country border.
test('showTruth hands the scored silhouette to the globe layer for country, state and extent targets', () => {
  const silhouette = [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]];
  const cases = [
    { id: 'country:Testland', source: 'country', country: 'Testland' },
    { id: 'state:test', source: 'state', country: 'United States', stateCode: 'CA' },
    { id: 'extent:test', source: 'extent' },
  ];
  for (const target of cases) {
    const { host, calls } = truthHost();
    const onComplete = () => {};
    loadShowTruth()(host, vectorToLonLat)({ ...target, centroid: lonLatToVector([1, 1]), silhouette }, onComplete);
    assert.deepEqual(calls, [['silhouette', silhouette, true, onComplete]], target.id);
  }
});

// Australia is the live case (2026-12-14): the round says main landmass only
// and the score used the mainland, so the reveal ring must not carry Tasmania.
test('Australia reveals its scored mainland silhouette, with no Tasmania-box points', () => {
  const australia = drawTargets.find((target) => target.name === 'Australia');
  assert.ok(australia, 'Australia is in the draw pool');
  const inTasmania = ([lng, lat]) => lng > 143 && lng < 149 && lat < -40 && lat > -44;
  assert.ok(!australia.silhouette.some(inTasmania), 'the scored silhouette is the mainland only');
  const { host, calls } = truthHost();
  loadShowTruth()(host, vectorToLonLat)(australia, () => {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'silhouette');
  assert.ok(!calls[0][1].some(inTasmania), 'the ring handed to the globe layer is the mainland only');
});

// The Prince Edward Island class: a state target whose region key failed.
// With a silhouette the region key is not consulted at all.
test('a state target with a silhouette never needs its region key', () => {
  const { host, calls } = truthHost();
  const silhouette = [[-63.5, 46.4], [-62.5, 46.4], [-62.5, 46.2], [-63.5, 46.2], [-63.5, 46.4]];
  const target = { id: 'state:prince-edward-island', source: 'state', country: 'Canada', stateCode: 'PE', centroid: [0.312, 0.7236, -0.6156], silhouette };
  loadShowTruth()(host, vectorToLonLat)(target, () => {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'silhouette');
  assert.equal(calls[0][1], silhouette);
});

// Fallback: a target whose silhouette is missing or empty still reveals its
// full outline rather than nothing, and says so on the console only.
test('a Canada state target without a silhouette falls back to its CA- region key, not US-', () => {
  const { host, calls } = truthHost();
  const showTruth = loadShowTruth()(host, vectorToLonLat);
  const target = { id: 'state:prince-edward-island', source: 'state', country: 'Canada', stateCode: 'PE', centroid: [0.312, 0.7236, -0.6156] };
  const warnings = quietly(() => showTruth(target, () => {}));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'region');
  assert.equal(calls[0][1], 'CA-PE');
  assert.equal(warnings.length, 1);
  assert.match(String(warnings[0][0]), /no silhouette/);
});

test('a US state target without a silhouette still falls back to its US- region key', () => {
  const { host, calls } = truthHost();
  const showTruth = loadShowTruth()(host, vectorToLonLat);
  const target = { id: 'state:california', source: 'state', country: 'United States', stateCode: 'CA', centroid: [0.5, 0.5, 0.5], silhouette: [] };
  quietly(() => showTruth(target, () => {}));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'region');
  assert.equal(calls[0][1], 'US-CA');
});
