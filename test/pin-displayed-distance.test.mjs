import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.location = { search: '' }; // config.js reads location at import
const { displayedKm, formatKm } = await import('../src/core/format.js');
const { flyoverTier, PINPOINT_KM, BULLSEYE_KM, NEAR_KM, BLOWOUT_KM } = await import('../src/core/config.js');
const { isScoringBullseye, scoreGuess, distanceScore, SCORING_BULLSEYE_KM } = await import('../src/game/scoring.js');
const { friendRows } = await import('../src/game/friend-rows.js');

test('displayedKm matches the formatter rounding', () => {
  for (const km of [0, 4.49, 4.5, 5.49, 5.5, 24.49, 24.5, 25.49, 25.5, 1234.5]) {
    assert.equal(formatKm(displayedKm(km)), `${Math.round(km).toLocaleString()} km`);
  }
});

test('the scoring radius and the flyover radius are the same 25 km', () => {
  assert.equal(SCORING_BULLSEYE_KM, BULLSEYE_KM);
  assert.equal(PINPOINT_KM, 5);
  assert.equal(NEAR_KM, 150);
});

// [exact km, displayed km], from just inside to just outside each display bucket
const around25 = [[24.49, 24], [24.5, 25], [25, 25], [25.49, 25], [25.5, 26], [26, 26]];
const around5 = [[4.49, 4], [4.5, 5], [5, 5], [5.49, 5], [5.5, 6], [6, 6]];

test('25 km boundary: score tier, bullseye check, flyover tier and earn all follow the displayed number', () => {
  for (const [exact, shown] of around25) {
    assert.equal(displayedKm(exact), shown);
    const bull = shown <= 25;
    assert.equal(isScoringBullseye(exact), bull, `isScoringBullseye(${exact})`);
    assert.equal(scoreGuess(exact) === 1000, bull, `scoreGuess(${exact}) tier`);
    assert.equal(['pinpoint', 'bullseye'].includes(flyoverTier(exact)), bull, `flyoverTier(${exact})`);
    // an exact km agrees with the whole number the player sees
    assert.equal(isScoringBullseye(exact), isScoringBullseye(shown));
    assert.equal(flyoverTier(exact), flyoverTier(shown));
  }
  assert.equal(flyoverTier(25.49), 'bullseye');
  assert.equal(flyoverTier(25.5), 'near');
  assert.equal(scoreGuess(25.49), 1000);
  assert.equal(scoreGuess(25.5), Math.round(distanceScore(25.5)));
});

test('5 km boundary: pinpoint flyover and earn follow the displayed number', () => {
  for (const [exact, shown] of around5) {
    assert.equal(displayedKm(exact), shown);
    const pin = shown <= 5;
    assert.equal(flyoverTier(exact) === 'pinpoint', pin, `flyoverTier(${exact})`);
    assert.equal(flyoverTier(exact), flyoverTier(shown));
    assert.equal(isScoringBullseye(exact), true); // 4 to 6 km are all inside the bullseye
  }
});

test('150 km and 8000 km boundaries follow the displayed number too', () => {
  assert.equal(flyoverTier(150.49), 'near');
  assert.equal(flyoverTier(150.5), 'normal');
  assert.equal(flyoverTier(BLOWOUT_KM + 0.49), 'normal'); // displays 8,000
  assert.equal(flyoverTier(BLOWOUT_KM + 0.5), 'blowout'); // displays 8,001
});

test('friend rows judge the displayed distance, matching their label', () => {
  const answer = { id: 'x', lat: 0, lng: 0 };
  // 0.2257 degrees of longitude on the equator is about 25.09 km
  const rows = friendRows([{ friendId: 'f', displayName: 'F', guess: { lat: 0, lng: 0.2257 } }], answer);
  assert.equal(rows[0].distance, '25 km');
  assert.equal(rows[0].bullseye, true);
  assert.equal(rows[0].score, 1000);
});
