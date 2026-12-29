import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { deriveDailyAggregate, consecutiveUtcStreak } from '../src/daily-aggregates.js';
import { isBullseye, isPostcard, scoreForDistance } from '../src/daily-score.js';
import { xpForCompletion } from '../src/progression.js';

globalThis.location = { search: '' };
const { scoreGuess } = await import('../../src/game/scoring.js');

test('server score curve matches client scoring and the distance-only, inclusive bullseye/postcard boundaries', () => {
  for (const distance of [0, 24.999, 25, 149.999, 150, 112, 301, 3500, 20000]) {
    assert.equal(scoreForDistance(distance), scoreGuess(distance), String(distance));
  }
  // isBullseye and isPostcard are distance-only (no score condition) and the
  // boundary is inclusive, matching the player's visible award (Sean,
  // 2026-12-08). The stored canonical distance_km is the server's own exact
  // recomputed distance, not the client's rounded display value, so the
  // helpers round internally.
  assert.equal(isBullseye(24.999), true);
  assert.equal(isBullseye(25), true);
  assert.equal(isPostcard(149.999), true);
  assert.equal(isPostcard(150), true);
});

test('pinpoint award boundaries and the 2026-12-30 date gate match the client', () => {
  assert.equal(scoreForDistance(5.49), 1000); // displays as 5 km: a pinpoint
  assert.equal(scoreForDistance(5.5), 999); // displays as 6 km: the curve
  assert.equal(scoreForDistance(21.11), 997);
  assert.equal(scoreForDistance(80.263), 986);
  assert.equal(scoreForDistance(20), 997); // no date: the current (pinpoint) award
  assert.equal(scoreForDistance(20, '2026-12-29'), 1000); // the old bullseye award
  assert.equal(scoreForDistance(20, '2026-12-30'), 997); // the pinpoint award from this date
  // client parity on the gated values too
  assert.equal(scoreForDistance(20, '2026-12-29'), scoreGuess(20, '2026-12-29'));
  assert.equal(scoreForDistance(20, '2026-12-30'), scoreGuess(20, '2026-12-30'));
});

test('isBullseye and isPostcard round the stored exact distance to match the displayed value, both sides of each boundary', () => {
  // 25.49 rounds to 25 and earns bullseye; 25.5 rounds to 26 and does not.
  assert.equal(isBullseye(25.49), true);
  assert.equal(isBullseye(25.5), false);
  // 150.49 rounds to 150 and earns postcard; 150.5 rounds to 151 and does not.
  assert.equal(isPostcard(150.49), true);
  assert.equal(isPostcard(150.5), false);
});

test('a stored round at displayed distance 25 counts as a bullseye for achievements and XP after the change', () => {
  const at = scoreForDistance(25);
  assert.equal(isBullseye(25), true);
  assert.equal(xpForCompletion(at, [{ distance_km: 25, score: at }]).bullseyes, 3);
});

test('canonical aggregates require five slots and use server round facts', () => {
  const rounds = Array.from({ length: 5 }, (_, slot) => ({
    slot, score: slot === 0 ? 1000 : 800, distance_km: slot === 0 ? 24.999 : 25,
    country: slot < 2 ? 'A' : `C${slot}`,
  }));
  assert.deepEqual(deriveDailyAggregate(rounds), {
    complete: true, totalScore: 4200, bullseyeCount: 5, distinctCountries: 4,
  });
  assert.equal(deriveDailyAggregate(rounds.slice(0, 4)).complete, false);
  assert.equal(deriveDailyAggregate([...rounds.slice(0, 4), { ...rounds[3] }]).complete, false);
  assert.equal(consecutiveUtcStreak(['2026-10-01', '2026-10-02', '2026-10-04', '2026-10-05'], '2026-10-05'), 2);
  assert.equal(consecutiveUtcStreak(['2026-10-01', '2026-10-02', '2026-10-04', '2026-10-05'], '2026-10-02'), 2);
});
