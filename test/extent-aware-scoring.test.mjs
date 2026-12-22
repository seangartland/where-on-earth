import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };

const { distanceKm } = await import('../src/core/math.js');
const { flyoverTier } = await import('../src/core/config.js');
const { distanceScore, scoreGuess, scoringDistanceKm } = await import('../src/game/scoring.js');
const { nearestExtentPoint, setExtentData } = await import('../src/game/extents.js');
const { isLandmark, isPlayableLocation } = await import('../src/daily.js');
const { isPoolLandmark } = await import('../src/modes/landmarks.js');

const load = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}`, import.meta.url), 'utf8'));
const cities = load('locations.json');
const landmarks = load('locations-bank.json');
const extents = load('extents.json');
setExtentData(extents);
const trivia = load('trivia-bank.json');
const expeditions = load('expeditions.json');
const weekly = load('weekly-expeditions.json');
// The dealt Pin days live in the worker migration that seeds the server's deal-once table.
const pins = Object.fromEntries([...readFileSync(new URL('../account-worker/migrations/0017_daily_pin_canonical_days.sql', import.meta.url), 'utf8').matchAll(/\('(\d{4}-\d{2}-\d{2})', '(\[[^']*\])'/g)].map((match) => [match[1], JSON.parse(match[2])]));
const byLandmarkId = new Map(landmarks.map((item) => [item.id, item]));

const APPROVED_AREAS = {
  'black-forest': 80,
  // Added 2026-10-30 with the 49-landform chunk; radii follow the same
  // ~0.5-0.6x longest-dimension precedent as the entries above. Kalahari
  // and Rub' al Khali left this map on 2026-11-01, converted to RESOLVE
  // ecoregion polygons in the borders five round.
  'gobi': 340,
  // Added 2026-10-30 with the audit-2 glaring landforms chunk; radii
  // follow the same precedent (Amazon at the Baikal-scale cap).
  'amazon-rainforest': 340,
  'aral-sea': 200,
  // Added 2026-10-30 with the diffuse conversions; radii per
  // docs/diffuse-review-2026-10-30.md (canal ring, chinampa core, terrace
  // clusters incl. Batad, beach crescent, Cappadocia core valleys, hill
  // field, Copper Canyon core, recentred Danakil, Nemegt outcrop belt,
  // Gibraltar narrows on the Bering Strait precedent). Xochimilco and
  // Cappadocia left this map on 2026-11-01, converted to OSM polygons in
  // the borders five round.
  'danakil-depression': 50,
  'strait-of-gibraltar': 30,
};

function destination(start, km, bearingDegrees = 73) {
  const angular = km / 6371.0088;
  const bearing = bearingDegrees * Math.PI / 180;
  const lat1 = start.lat * Math.PI / 180;
  const lng1 = start.lng * Math.PI / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular)
    + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
  const lng2 = lng1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
    Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
  );
  return { lat: lat2 * 180 / Math.PI, lng: lng2 * 180 / Math.PI };
}

const close = (actual, expected, tolerance = 1e-8) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
};

test('all approved areas clamp inside and boundary guesses, then subtract outside', () => {
  const actualMap = Object.fromEntries(landmarks
    .filter((item) => item.kind === 'area' && Object.hasOwn(item, 'extentKm'))
    .map((item) => [item.id, item.extentKm]));
  assert.deepEqual(actualMap, APPROVED_AREAS);

  for (const [id, extentKm] of Object.entries(APPROVED_AREAS)) {
    const target = byLandmarkId.get(id);
    for (const [factor, expected] of [[0.5, 0], [1, 0], [1.5, extentKm * 0.5]]) {
      const guess = destination(target, extentKm * factor);
      const adjusted = scoringDistanceKm(guess, target);
      close(adjusted, expected, 1e-8);
      assert.ok(adjusted >= 0);
    }
  }
});

test('extent validation is own-property, finite, positive, and clamps exact zero', () => {
  const guess = { lat: 0, lng: 1 };
  const target = { lat: 0, lng: 0 };
  const raw = distanceKm(guess, target);
  assert.equal(scoringDistanceKm(target, { ...target, extentKm: 30 }), 0);
  assert.equal(scoringDistanceKm(guess, { ...target, extentKm: raw }), 0);
  assert.equal(scoringDistanceKm(guess, { ...target, extentKm: raw + 1 }), 0);
  for (const extentKm of [undefined, null, 0, -1, '30', NaN, Infinity]) {
    assert.ok(Object.is(scoringDistanceKm(guess, { ...target, extentKm }), raw));
  }
  assert.ok(Object.is(scoringDistanceKm(guess, target), raw));
  const inherited = Object.assign(Object.create({ extentKm: 30 }), target);
  assert.ok(Object.is(scoringDistanceKm(guess, inherited), raw));
});

test('adjusted exact distance drives score, display rounding, tiers, postcard and Survival boundaries', () => {
  const target = { lat: 0, lng: 0, extentKm: 40 };
  const postcardEarn = (km) => ({ pinpoint: 3, bullseye: 2, near: 1 }[flyoverTier(km)] || 0);
  for (const expected of [0, 24.999, 25, 149.999, 150, 151]) {
    const exact = scoringDistanceKm(destination(target, target.extentKm + expected, 90), target);
    close(exact, expected, 1e-8);
    assert.equal(Math.round(distanceScore(exact)), Math.round(1000 * Math.exp(-((exact / 3500) ** 1.13))));
    assert.equal(Math.round(exact), Math.round(expected));
    // Test the exact numeric boundaries independently of the tiny error from
    // constructing a point on a sphere at a requested distance. Tiers follow
    // the rounded displayed value, not the exact one (Sean's 2026-12-08 ruling).
    const shown = Math.round(expected);
    assert.equal(flyoverTier(expected), shown <= 5 ? 'pinpoint' : shown <= 25 ? 'bullseye' : shown <= 150 ? 'near' : 'normal');
    assert.equal(postcardEarn(expected), shown <= 5 ? 3 : shown <= 25 ? 2 : shown <= 150 ? 1 : 0);
  }
  const survivalSource = readFileSync(new URL('../src/modes/survival.js', import.meta.url), 'utf8');
  assert.match(survivalSource, /survival\.missed = kmExact > SURVIVAL_LIMIT_KM/);
});

test('flyoverTier classifies on the rounded displayed distance, both sides of each boundary', () => {
  // 25.49 displays "25" and earns bullseye; 25.5 displays "26" and does not.
  assert.equal(flyoverTier(25.49), 'bullseye');
  assert.equal(flyoverTier(25.5), 'near');
  // 5.49 displays "5" and earns pinpoint; 5.5 displays "6" and does not.
  assert.equal(flyoverTier(5.49), 'pinpoint');
  assert.equal(flyoverTier(5.5), 'bullseye');
  // 150.49 displays "150" and earns near/postcard; 150.5 displays "151" and does not.
  assert.equal(flyoverTier(150.49), 'near');
  assert.equal(flyoverTier(150.5), 'normal');
});

test('cities and point landmarks preserve the raw number and frozen score fixtures', () => {
  const samples = [
    ['tokyo-japan', 0, { lat: 36.91136, lng: 137.41829 }, 251.05352006657486, 251, 950, 950],
    ['enugu-ng', 2, { lat: 7.67582, lng: 5.15323 }, 292.9841319554443, 293, 941, 941],
    ['krasnoyarsk-ru', 4, { lat: 57.27192, lng: 90.58576 }, 198.46724682154738, 198, 962, 962],
  ];
  const byCityId = new Map(cities.map((item) => [item.id, item]));
  for (const [id, round, guess, frozenKm, rounded, base, weighted] of samples) {
    const target = byCityId.get(id);
    const raw = distanceKm(guess, target);
    assert.ok(Object.is(scoringDistanceKm(guess, target), raw));
    close(raw, frozenKm, 1e-10);
    assert.deepEqual([Math.round(raw), Math.round(distanceScore(raw)), scoreGuess(raw, round)], [rounded, base, weighted]);
  }
  for (const id of ['machu-picchu', 'uluru']) {
    const target = byLandmarkId.get(id);
    const guess = destination(target, 123.456);
    const raw = distanceKm(guess, target);
    assert.ok(Object.is(scoringDistanceKm(guess, target), raw));
  }
});

test('extent geometry scores its shipped line and polygon geometry', () => {
  const reef = byLandmarkId.get('great-barrier-reef');
  assert.equal(scoringDistanceKm({ lat: -18, lng: 147 }, reef), 0);
  const outside = { lat: -18, lng: 151.6029 };
  const near = nearestExtentPoint(reef, outside);
  close(scoringDistanceKm(outside, reef), distanceKm(outside, near), 1e-8);
  close(scoringDistanceKm(outside, reef), near.km, 1e-8);

  const canyon = byLandmarkId.get('grand-canyon');
  const [lng, lat] = extents['grand-canyon'].lines[0][20];
  assert.equal(scoringDistanceKm({ lat, lng }, canyon), 0);
});

test('fixed dealt Daily selections and serialized round fields stay frozen', () => {
  const fixtures = [
    ['2026-10-18', ['tokyo-japan', 'boise-usa', 'enugu-ng', 'ciudad-juarez-mx', 'krasnoyarsk-ru'], [251.05352006657486, 231.86657960125547, 292.9841319554443, 259.6144718086858, 198.46724682154738], [[251, 950, 950], [232, 955, 955], [293, 941, 941], [260, 948, 948], [198, 962, 962]]],
    ['2026-11-03', ['kota-kinabalu-my', 'brisbane-australia', 'port-vila-vanuatu', 'dili-timor-leste', 'limassol-cy'], [293.2071286729357, 270.15756704413525, 284.5587253227626, 292.5216854592254, 253.27139316113895], [[293, 941, 941], [270, 946, 946], [285, 943, 943], [293, 941, 941], [253, 950, 950]]],
  ];
  const byId = new Map(cities.map((item) => [item.id, item]));
  for (const [date, expectedIds, expectedExact, expectedScores] of fixtures) {
    const ids = pins[date];
    assert.deepEqual(ids, expectedIds);
    const results = ids.map((id, round) => {
      const target = byId.get(id);
      const guess = { lat: target.lat + 1.2345, lng: target.lng - 2.3456 };
      const distanceExact = scoringDistanceKm(guess, target);
      return { guess, distance: Math.round(distanceExact), base: Math.round(distanceScore(distanceExact)), score: scoreGuess(distanceExact, round), distanceExact };
    });
    assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(results[0]))), ['guess', 'distance', 'base', 'score', 'distanceExact']);
    results.forEach((result, round) => close(result.distanceExact, expectedExact[round], 1e-10));
    assert.deepEqual(results.map((result) => [result.distance, result.base, result.score]), expectedScores);
    assert.ok(results.every((result) => result.score === result.base));
  }
});

test('landmark pool preserves point landmarks, approved areas, and banked extents', () => {
  const oldPool = landmarks.filter((item) => item.kind === 'landmark' && isPlayableLocation(item));
  const newPool = landmarks.filter(isPoolLandmark);
  assert.deepEqual(newPool.filter((item) => item.kind === 'landmark').map((x) => x.id), oldPool.map((x) => x.id));
  assert.deepEqual(newPool.filter((item) => item.kind === 'area').map((x) => x.id).sort(), Object.keys(APPROVED_AREAS).sort());
  const bankedExtentIds = newPool.filter((item) => item.kind === 'extent').map((x) => x.id).sort();
  assert.ok(bankedExtentIds.every((id) => Object.hasOwn(extents, id)));

  const playable = { image: 'real.jpg', lat: 0, lng: 0 };
  for (const item of [
    { ...playable, kind: 'settlement', extentKm: 30 },
    { ...playable, kind: 'area' },
    { ...playable, kind: 'area', extentKm: 0 },
    { ...playable, kind: 'area', extentKm: '30' },
    { ...playable, kind: 'lake', extentKm: 30 },
  ]) assert.equal(isPoolLandmark(item), false);
  assert.equal(isPoolLandmark(trivia.find((item) => item.id === 'gurudongmar-lake')), false);
});

test('other mode catalogs remain center-scored and independent', () => {
  assert.ok(cities.filter((item) => isPlayableLocation(item) && !isLandmark(item)).every((item) => !Object.hasOwn(item, 'extentKm')));
  assert.ok(trivia.every((item) => !Object.hasOwn(item, 'extentKm')));
  const islandIds = ['easter-island', 'galapagos-islands', 'lord-howe-island'];
  // Sean 2026-10-29 (scrub round 2 split) supersedes his 2026-10-18 extent
  // calls for these three: all are quarantined as extent candidates, so
  // they are absent from the bank and any route referencing them must
  // resolve-or-skip them.
  assert.ok(islandIds.every((id) => !byLandmarkId.has(id)));
  assert.ok(weekly.every((route) => islandIds.every((id) => !route.locationIds.includes(id))));
  const catalogSource = readFileSync(new URL('../pvp-worker/src/catalog.js', import.meta.url), 'utf8');
  assert.ok(Object.keys(APPROVED_AREAS).every((id) => !catalogSource.includes(`\"${id}\"`)));
  const tapCountrySource = readFileSync(new URL('../src/modes/tap-country.js', import.meta.url), 'utf8');
  assert.doesNotMatch(tapCountrySource, /scoringDistanceKm|extentKm/);
});

test('runtime has one extent-aware call site and retains existing zero-km copy path', () => {
  const roundSource = readFileSync(new URL('../src/game/round.js', import.meta.url), 'utf8');
  assert.equal((roundSource.match(/scoringDistanceKm\(guess, answer\)/g) || []).length, 1);
  assert.doesNotMatch(roundSource, /Inside the feature/);
  assert.match(roundSource, /beginBullseyeReveal\(guess, answer, km,/);
  assert.match(roundSource, /beginTravelReveal\(guess, answer, km,/);
});
