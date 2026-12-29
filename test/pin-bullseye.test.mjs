import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  layoutSeals, renderedCentre, sealRenderOrder, applyBullseye, bullseyeState, bullseyeChipText, burstFrame, friendBadge, ringSpriteSpec,
  BULLSEYE_GUARD_R, BULLSEYE_RING_PT, BULLSEYE_RING_OFFSET_PT, BURST_MS, FRIEND_BADGE_PT, FRIEND_BADGE_OFFSET_PT, FRIEND_SCALE, CROWD_SCALE,
} from '../src/globe/seal-layout.js';

globalThis.location = { search: '' }; // config.js reads location at import, as friend-rows.test.mjs does
const { isScoringBullseye, isScoringPinpoint, scoreGuess, distanceScore } = await import('../src/game/scoring.js');
const { friendRows } = await import('../src/game/friend-rows.js');

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const S = 31; // R = 15.5 pt, so the 0.5 R guard is 7.75 pt
const R = S / 2;
const near = (a, b, eps = 0.5) => Math.abs(a - b) <= eps;
const player = (x, y) => ({ id: 'me', role: 'player', x, y, dist: 0, name: 'You' });
const friend = (id, x, y, dist = 100, name = id) => ({ id, role: 'friend', x, y, dist, name });
const answer = { x: 200, y: 300 };

// The whole pin-side path without a renderer: bullseye test, then the layout.
function render(seals, scoring) {
  const { seals: adjusted, bullseye } = applyBullseye(seals, { answer, scoring, S });
  const layout = layoutSeals(adjusted, S);
  const at = (id) => renderedCentre(layout.items.get(id));
  return { bullseye, layout, at };
}

test('(a) scoring bullseye, gap within 0.5 R: medallion centred on the answer, ring present, chip label right', () => {
  const km = 1;
  assert.ok(isScoringBullseye(km));
  const { bullseye, at } = render([player(204, 300)], isScoringBullseye(km)); // gap 4 pt <= 7.75
  assert.equal(bullseye.mode, 'snap');
  assert.ok(near(at('me').x, answer.x, 0.5) && near(at('me').y, answer.y, 0.5), 'medallion centre on the answer');
  assert.deepEqual(bullseye.ringAt, answer);
  assert.ok(near(bullseye.ringRadius, R + BULLSEYE_RING_OFFSET_PT, 1e-9), 'ring radius R + 4 pt');
  assert.equal(bullseye.ringStroke, BULLSEYE_RING_PT);
  assert.equal(BULLSEYE_RING_PT, 3);
  assert.equal(bullseye.hideAnswerDot, true, 'the answer white core is hidden');
  assert.equal(bullseyeChipText('1 km'), 'Bullseye \u00b7 1 km');
  // the edge of the guard still snaps
  assert.equal(bullseyeState({ scoring: true, player: { x: 200 + BULLSEYE_GUARD_R * R, y: 300 }, answer, S }).mode, 'snap');
});

test('(b) scoring bullseye, gap over 0.5 R: medallion stays at the true point, ring on the answer', () => {
  const { bullseye, at } = render([player(212, 300)], true); // gap 12 pt > 7.75
  assert.equal(bullseye.mode, 'guard');
  assert.ok(near(at('me').x, 212, 1e-9) && near(at('me').y, 300, 1e-9), 'medallion not displaced');
  assert.deepEqual(bullseye.ringAt, answer, 'ring is on the answer point, not around the medallion');
  assert.ok(near(bullseye.ringRadius, R + 4, 1e-9));
  assert.equal(bullseye.hideAnswerDot, false, 'the answer dot stays');
  // judged again on a zoom change: the same tap 6 pt apart snaps, 12 pt apart guards
  const zoomedOut = render([player(206, 300)], true).bullseye;
  assert.equal(zoomedOut.mode, 'snap');
});

test('(c) a near miss in the On target range keeps the medallion at the true point, answer dot above, no ring', () => {
  const km = 30;
  assert.equal(isScoringBullseye(km), false);
  const { bullseye, at, layout } = render([player(210, 300)], isScoringBullseye(km)); // overlapping on screen, not a scoring bullseye
  assert.equal(bullseye.mode, 'none');
  assert.equal(bullseye.ringAt, null, 'no ring');
  assert.equal(bullseye.hideAnswerDot, false);
  assert.ok(near(at('me').x, 210, 1e-9) && near(at('me').y, 300, 1e-9), 'medallion at the true tap point');
  assert.ok(sealRenderOrder(layout.items.get('me'), 0) < 14, 'answer dot (order 14) above the medallion (9)');
  assert.match(read('src/globe/pin.js'), /this\.core\.renderOrder = 14;/);
});

test('(d) a bullseye friend carries the ring badge at their true point and does not move', () => {
  const rows = friendRows([
    { friendId: 'thadd', displayName: 'Thadd', guess: { lat: 10, lng: 10.1 } }, // about 11 km from the answer
    { friendId: 'far', displayName: 'Far', guess: { lat: 10, lng: 12 } },
  ], { lat: 10, lng: 10 });
  const thadd = rows.find((r) => r.friendId === 'thadd');
  assert.equal(thadd.bullseye, true);
  assert.equal(rows.find((r) => r.friendId === 'far').bullseye, false);
  // The ring badge is the bullseye construct. Max points is a separate,
  // tighter check since 2026-12-30 (the pinpoint, Sean 2026-12-29), so a
  // bullseye friend in the 6 to 25 km band scores the curve, not 1,000.
  assert.equal(isScoringPinpoint(thadd.kmExact), false);
  assert.equal(thadd.score, Math.round(distanceScore(thadd.kmExact)));
  assert.ok(thadd.score < 1000);

  const friendSeal = friend('thadd', 230, 300);
  const { layout, at } = render([player(204, 300), friendSeal], true);
  const item = layout.items.get('thadd');
  assert.ok(near(at('thadd').x, 230, 1e-9) && near(at('thadd').y, 300, 1e-9), 'friend stays on the true point');
  const badge = friendBadge(item, true);
  assert.ok(near(badge.radius, FRIEND_SCALE * R + FRIEND_BADGE_OFFSET_PT, 1e-9), 'R_friend + 2 pt');
  assert.equal(badge.stroke, FRIEND_BADGE_PT);
  assert.equal(FRIEND_BADGE_PT, 2);
  assert.deepEqual([badge.x, badge.y], [230, 300]);
  assert.equal(friendBadge(item, false), null, 'no badge without a scoring bullseye');
  assert.equal(friendBadge(layout.items.get('me'), true), null, 'the player has the ring, not the badge');
  // badge follows the medallion's drawn scale in a crowd (0.65 R)
  const crowd = layoutSeals([player(100, 100), friend('a', 112, 100), friend('b', 100, 114)], S);
  assert.ok(near(friendBadge(crowd.items.get('a'), true).radius, CROWD_SCALE * R + 2, 1e-9));
  // the badge is there whether or not the player bullseyed
  assert.ok(friendBadge(render([player(260, 300), friendSeal], false).layout.items.get('thadd'), true));
  // no burst for friends: the burst belongs to the answer pin only
  assert.match(read('src/globe/pin.js'), /const burst = ringOn && this\.burstAt/);
});

test('(e) when the player bullseyes, no friend is rendered at the answer point and none ever snaps', () => {
  const friends = [friend('a', 205, 300, 5), friend('b', 196, 303, 6), friend('c', 200, 316, 7)];
  const seals = [player(203, 300), ...friends];
  const { bullseye, at, layout } = render(seals, true);
  assert.equal(bullseye.mode, 'snap');
  for (const f of friends) {
    assert.ok(near(at(f.id).x, f.x, 1e-9) && near(at(f.id).y, f.y, 1e-9), `${f.id} on its true point`);
    assert.ok(Math.hypot(at(f.id).x - answer.x, at(f.id).y - answer.y) > 1, `${f.id} is not at the answer point`);
  }
  const passed = applyBullseye(seals, { answer, scoring: true, S }).seals;
  for (const f of friends) assert.equal(passed.find((s) => s.id === f.id), f, 'friend objects pass through untouched');
  assert.ok(layout.items.get('me').order > layout.items.get('a').order, 'player stays above friends');
});

test('the scoring check is the game function, not a new radius', () => {
  assert.equal(isScoringBullseye(24.9), true);
  assert.equal(isScoringBullseye(25), true); // displays as 25 km, so it is a bullseye
  assert.equal(isScoringBullseye(25.49), true);
  assert.equal(isScoringBullseye(25.5), false); // displays as 26 km
  assert.equal(scoreGuess(24.9), Math.round(distanceScore(24.9)));
  assert.equal(scoreGuess(25.49), Math.round(distanceScore(25.49)));
  assert.ok(scoreGuess(25.5) < 1000);
  assert.equal(scoreGuess(5.49), 1000); // the pinpoint, not the bullseye, awards max points now
  const pin = read('src/globe/pin.js');
  const round = read('src/game/round.js');
  assert.match(round, /scoredBullseye = isScoringBullseye\(kmExact\)/);
  assert.match(pin, /scoring: pin\.scoredBullseye/);
  assert.doesNotMatch(pin, /BULLSEYE_KM|< ?25\b/);
});

test('burst: ring 1.0 to 1.6, opacity 0.9 to 0 over 450 ms, ease-out; reduced motion shows the static ring only', () => {
  assert.equal(BURST_MS, 450);
  const start = burstFrame(0);
  assert.ok(near(start.scale, 1, 1e-9) && near(start.opacity, 0.9, 1e-9));
  const mid = burstFrame(BURST_MS / 2);
  assert.ok(mid.scale > 1.3 && mid.opacity < 0.45, 'ease-out is front-loaded');
  assert.equal(burstFrame(BURST_MS), null);
  assert.equal(burstFrame(100, true), null, 'reduced motion skips the burst');
  assert.equal(burstFrame(-5), null);
});

test('ring sprite sizing keeps the stroke to the spec within one texture px', () => {
  for (const [radius, stroke] of [[R + 4, 3], [0.8 * R + 2, 2], [0.65 * R + 2, 2]]) {
    const { widthPt, strokePx } = ringSpriteSpec(radius, stroke);
    assert.ok(Math.abs((strokePx * widthPt) / 128 - stroke) < 0.2, `stroke ${stroke} pt`);
  }
});

test('the player is displaced only by the bullseye snap: spread never moves the player, friends never snap', () => {
  const pin = read('src/globe/pin.js');
  assert.match(pin, /target\.x \+= \(this\.snapVec\.x \/ Math\.max\(state\.viewW, 1\)\) \* 2/);
  assert.doesNotMatch(pin, /friendBullseye[^\n]*snapVec/);
  assert.match(read('src/modes/daily-friends.js'), /pin\.friendBullseye = Boolean\(row\.bullseye\)/);
  const { bullseye } = render([player(500, 500)], true);
  assert.equal(bullseye.mode, 'guard', 'a far tap that somehow scored never moves');
});
