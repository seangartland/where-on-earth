import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fanRequiredRadius, friendStackFanLayout, friendStackFanOffsets, friendStackState } from '../src/globe/friend-stack.js';

const dailyFriends = readFileSync(new URL('../src/modes/daily-friends.js', import.meta.url), 'utf8');

test('three clustered friend guesses fold to two discs and an honest +N, never the own seal', () => {
  const own = { id: 'own', role: 'own' };
  const friends = ['ada', 'bea', 'cy', 'dee'].map((id) => ({ id, role: 'friend' }));
  const folded = friendStackState(friends);

  assert.deepEqual(folded.shown.map((friend) => friend.id), ['ada', 'bea']);
  assert.deepEqual(folded.folded.map((friend) => friend.id), ['cy', 'dee']);
  assert.equal(folded.chipCount, 2);
  assert.ok(!folded.shown.includes(own));
  assert.ok(!folded.folded.includes(own));

  const fanned = friendStackState(friends, true);
  assert.equal(fanned.expanded, true);
  assert.deepEqual(fanned.shown.map((friend) => friend.id), ['ada', 'bea', 'cy', 'dee']);
  assert.equal(fanned.folded.length, 0);
  assert.equal(fanned.chipCount, 0);
  // This state helper is called only after the production projected-disc
  // cluster query has selected friend pins; it is not a separate UI stack.
  assert.match(dailyFriends, /visibleFriendStackGroups\(\)/);
  assert.match(dailyFriends, /friendStackState\(stack\.pins, stack\.expanded\)/);
  assert.match(dailyFriends, /pin\.stackMode = stack\.expanded \? 'fan' : 'stack'/);
  assert.match(dailyFriends, /pin\.stackMode = 'folded'/);
});

test('one or two friends keep the existing displacement path, without a stack', () => {
  assert.equal(friendStackState([{ id: 'a' }]), null);
  assert.equal(friendStackState([{ id: 'a' }, { id: 'b' }]), null);
});

test('fan settles at the intended offsets from each undisplaced disc centre', () => {
  const centres = [{ x: 200, y: 160 }, { x: 200, y: 160 }, { x: 200, y: 160 }, { x: 200, y: 160 }];
  const offsets = friendStackFanOffsets(centres, 24, 400, 320);
  const radius = 24 * 1.68;
  const expected = [
    [0, -radius], [radius, 0], [0, radius], [-radius, 0],
  ];
  offsets.forEach((offset, index) => {
    assert.ok(Math.abs(offset.x - expected[index][0]) < 1e-9);
    assert.ok(Math.abs(offset.y - expected[index][1]) < 1e-9);
  });
  assert.match(dailyFriends, /x: x - pin\.stackOffset\.x, y: y - pin\.stackOffset\.y/);
});

// ---- Fan redesign (DESIGN-PIN-FAN.md): gap-centred rotation, 1.05 S answer
// clearance via a uniform radius bump, six-slot cap with an in-fan +N chip.
const S = 34; // the gate's own zoom: country scale, S at its 34 pt ceiling
const FRIEND = 0.8 * S;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const same = (n) => Array.from({ length: n }, () => ({ x: 300, y: 300 }));
const answerSouth = (n) => ({ x: 300, y: 300 + FRIEND * Math.max(1.35, Math.min(n, 6) * 0.42) });
const slotsOf = (n, answer) => friendStackFanOffsets(same(n), FRIEND, 800, 800, answer)
  .map((o) => ({ x: 300 + o.x, y: 300 + o.y }));
const bearingDeg = (p) => (Math.atan2(p.y - 300, p.x - 300) * 180 / Math.PI + 360) % 360;

test('answer due south, four friends: gap centred on the answer, nearest slot 45 degrees off', () => {
  const answer = answerSouth(4); // one fan radius south, the gate's failing geometry
  const slots = slotsOf(4, answer);
  const bearings = slots.map(bearingDeg).map((b) => Math.round(b)).sort((a, b) => a - b);
  assert.deepEqual(bearings, [45, 135, 225, 315]);
  const nearestAngle = Math.min(...slots.map((s) => Math.abs(bearingDeg(s) - 90)));
  assert.ok(near(nearestAngle, 45, 1e-6));
  // Rotation alone leaves the nearest slot at 1.029 S: short of 1.05 S, so the
  // whole ring is bumped uniformly until it clears.
  const clearance = Math.min(...slots.map((s) => Math.hypot(s.x - answer.x, s.y - answer.y)));
  assert.ok(near(clearance, 1.05 * S, 1e-6), `clearance ${clearance} vs ${1.05 * S}`);
  const radii = slots.map((s) => Math.hypot(s.x - 300, s.y - 300));
  radii.forEach((r) => assert.ok(near(r, radii[0], 1e-6)), 'ring stays circular');
  assert.ok(radii[0] > FRIEND * 1.68, 'radius bumped above the base radius');
});

test('radius bump quadratic at the design values (Scenario A, answer one base radius away)', () => {
  // [n, base radius in S, r_used in S] from DESIGN section 3, Scenario A.
  const worked = [[3, 1.080, 1.080], [4, 1.344, 1.397], [5, 1.680, 1.716], [6, 2.016, 2.040]];
  for (const [n, baseS, usedS] of worked) {
    const answer = answerSouth(n);
    const layout = friendStackFanLayout(same(n), FRIEND, 800, 800, answer);
    assert.ok(near(layout.baseRadius / S, baseS, 5e-4), `n=${n} base`);
    assert.ok(near(layout.radius / S, usedS, 6e-4), `n=${n} used ${layout.radius / S}`);
    assert.ok(near(layout.start, Math.PI / 2 + Math.PI / n, 1e-9), `n=${n} start angle`);
    const nearest = Math.min(...layout.slots.map((s) => Math.hypot(s.x - answer.x, s.y - answer.y)));
    assert.ok(nearest >= 1.05 * S - 1e-6, `n=${n} clears 1.05 S`);
  }
  // n = 3 clears on rotation alone: no bump.
  assert.equal(friendStackFanLayout(same(3), FRIEND, 800, 800, answerSouth(3)).radius, FRIEND * 1.35);
  // The bump is the larger root of dist(r) = 1.05 S.
  assert.ok(near(fanRequiredRadius(1.344 * S, Math.PI / 4, 1.05 * S) / S, 1.3969, 5e-4));
  // Bumps at S = 34 are under 2 pt (design: +1.80 / +1.23 / +0.81 pt).
  [[4, 1.80], [5, 1.23], [6, 0.81]].forEach(([n, pt]) => {
    const layout = friendStackFanLayout(same(n), FRIEND, 800, 800, answerSouth(n));
    assert.ok(near(layout.radius - layout.baseRadius, pt, 0.03), `n=${n} bump ${layout.radius - layout.baseRadius}`);
  });
});

test('answer coincident with the anchor keeps the legacy north-first fan, no bump', () => {
  const legacy = friendStackFanOffsets(same(4), FRIEND, 800, 800);
  for (const answer of [{ x: 300, y: 300 }, { x: 300.4, y: 299.7 }]) { // d_a < 1 pt
    const layout = friendStackFanLayout(same(4), FRIEND, 800, 800, answer);
    assert.equal(layout.start, -Math.PI / 2);
    assert.equal(layout.radius, layout.baseRadius);
    assert.deepEqual(friendStackFanOffsets(same(4), FRIEND, 800, 800, answer), legacy);
  }
  // Every slot is a full base radius from a coincident answer: 1.344 S or more.
  assert.ok(FRIEND * 1.68 >= 1.05 * S);
});

test('a distant answer rotates the gap toward it but needs no bump', () => {
  const answer = { x: 300 + 4 * S, y: 300 }; // due east, 4 S away
  const layout = friendStackFanLayout(same(5), FRIEND, 800, 800, answer);
  assert.ok(near(layout.start, Math.PI / 5, 1e-9));
  assert.equal(layout.radius, layout.baseRadius);
});

test('the fan caps at six ring slots: eight friends are five discs plus a +3 chip', () => {
  const friends = Array.from({ length: 8 }, (_, i) => ({ id: `f${i}` }));
  const fanned = friendStackState(friends, true);
  assert.deepEqual(fanned.shown.map((f) => f.id), ['f0', 'f1', 'f2', 'f3', 'f4']);
  assert.deepEqual(fanned.folded.map((f) => f.id), ['f5', 'f6', 'f7']);
  assert.equal(fanned.chipCount, 3);
  assert.equal(friendStackState(friends.slice(0, 7), true).chipCount, 2);
  const six = friendStackState(friends.slice(0, 6), true);
  assert.equal(six.shown.length, 6);
  assert.equal(six.folded.length, 0);
  assert.equal(six.chipCount, 0);
  // Collapsed stacks are unchanged: two discs, everything else folded.
  const collapsed = friendStackState(friends);
  assert.equal(collapsed.shown.length, 2);
  assert.equal(collapsed.chipCount, 6);

  // Six ring slots for eight centres; pin 5 (the chip's carrier) takes the sixth.
  const layout = friendStackFanLayout(same(8), FRIEND, 800, 800, answerSouth(8));
  assert.equal(layout.ring, 6);
  assert.equal(layout.slots.length, 6);
  const offsets = friendStackFanOffsets(same(8), FRIEND, 800, 800, answerSouth(8));
  assert.equal(offsets.length, 8);
  assert.deepEqual(offsets[5], offsets[7]);
  // No two ring slots overlap as discs.
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      const a = layout.slots[i];
      const b = layout.slots[j];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= FRIEND - 1e-9);
    }
  }
});

test('daily-friends passes the answer through, draws the in-fan chip, and uses one size formula', () => {
  assert.match(dailyFriends, /friendStackFanOffsets\(centres, size, state\.viewW, state\.viewH, fanAnswerPosition\(v\)\)/);
  assert.match(dailyFriends, /size = 0\.8 \* screenSealPixels\(state\.dist, state\.maxDist\)/);
  assert.doesNotMatch(dailyFriends, /maxDist - 1, 0\.01/);
  assert.match(dailyFriends, /makeStackChipTexture\(pin\.stackChipCount\)/);
});

test('the open fan chip opens the full friends list; discs and collapsed stacks keep their paths', () => {
  assert.match(dailyFriends, /setSheetExpanded\(true\)/);
  assert.match(dailyFriends, /function fanChipCarrier\(v, pin\)[\s\S]*?!!stack\?\.expanded && pin\.stackMode === 'stack' && pin\.stackChipCount > 0/);
  // chip hit area: the visible chip is tested, not only the hidden badge
  assert.match(dailyFriends, /fanChipCarrier\(v, pin\) \? \[pin\.core, pin\.badge, pin\.stackChip\]/);
  const pick = dailyFriends.slice(dailyFriends.indexOf('function pickFriend'));
  const chipAt = pick.indexOf('fanChipCarrier(v, pinPool[best])');
  const toggleAt = pick.indexOf('stack.expanded = !stack.expanded');
  assert.ok(chipAt > 0 && chipAt < toggleAt, 'chip branch runs before the toggle');
  assert.match(pick, /foldExpandedStacks\(v\);\s*openFullFriendsList\(v\);\s*return true/);
  // other close paths: empty-globe tap folds, in-fan discs still toggle
  assert.match(pick, /if \(best < 0\) return foldExpandedStacks\(v\)/);
  assert.match(pick, /stack\.expanded = !stack\.expanded/);
  // strip fallback shows all friends
  assert.match(dailyFriends, /v\.expanded = true; renderChips\(v\)/);
});

test('friend reveal framing hands the solver unit vectors, not {lat, lng} (giant-disc regression)', async () => {
  // Old line passed v.answer / v.localGuess ({lat, lng}) straight to the
  // solver: NaN yaw/pitch and dist 14, so the globe and pins vanished and only
  // the atmosphere disc was left (Sean, 2026-12-22).
  const call = dailyFriends.match(/frameAnswerCenteredRevealPoints\(([\s\S]*?)\n\s*\);/)[1];
  assert.match(call, /latLngToVec3\(v\.answer\.lat, v\.answer\.lng\)/);
  assert.match(call, /v\.localGuess[\s\S]*latLngToVec3\(guess\.lat, guess\.lng\)/);
  assert.doesNotMatch(call, /^\s*v\.answer,/);

  const { solveAnswerCenteredRevealFraming } = await import('../src/globe/reveal-framing.js');
  const DEG = Math.PI / 180;
  const vec = ({ lat, lng }) => {
    const phi = (lng + 180) * DEG, la = lat * DEG;
    return { x: -Math.cos(phi) * Math.cos(la), y: Math.sin(la), z: Math.sin(phi) * Math.cos(la) };
  };
  const base = {
    safeTop: 130, safeBottom: 467, viewW: 393, viewH: 852, fov: 36, deg: DEG,
    pitchLimit: 75 * DEG, sceneMinDist: 1.32, currentYaw: 0, currentPitch: 0.3,
  };
  const toledo = { lat: 39.8628, lng: -4.0273 };
  const guesses = [{ lat: 41.4, lng: -3.0 }, { lat: 37.6, lng: -4.5 }];
  const good = solveAnswerCenteredRevealFraming({ ...base, answer: vec(toledo), guesses: guesses.map(vec) });
  assert.ok(Number.isFinite(good.yaw) && Number.isFinite(good.pitch));
  assert.ok(good.dist < 14 && good.allFit);
  // The failure the old call produced, so the test documents what it guards.
  const bad = solveAnswerCenteredRevealFraming({ ...base, answer: toledo, guesses });
  assert.ok(Number.isNaN(bad.yaw) && bad.dist === 14);
});
