import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  layoutSeals, spreadTargets, sealRenderOrder, badgeCentre, renderedCentre, pulseScale, easeOut,
  CROWD_SCALE, FRIEND_SCALE, SPREAD_GAP_PT, SPREAD_CAP_R,
} from '../src/globe/seal-layout.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const S = 31; // R = 15.5 pt, friend 12.4 pt (the exhibits' sizes)
const R = S / 2;
const near = (a, b, eps = 0.5) => Math.abs(a - b) <= eps;
const player = (x, y, id = 'me') => ({ id, role: 'player', x, y, dist: 0, name: 'You' });
const friend = (id, x, y, dist = 100, name = id) => ({ id, role: 'friend', x, y, dist, name });
const spreadAll = (layout) => {
  const out = new Map();
  for (const cluster of layout.clusters) {
    if (cluster.buriedCount > 0) for (const [id, to] of spreadTargets(layout, cluster)) out.set(id, to);
  }
  return out;
};

test('(a) Vladivostok-style round: gap above r_a + r_b, both seals drawn on their projected points', () => {
  const seals = [player(100, 200), friend('thadd', 130, 200, 400)]; // gap 30 > 15.5 + 12.4
  const layout = layoutSeals(seals, S);
  assert.equal(layout.clusters.length, 0, 'merely near is not a cluster');
  for (const seal of seals) {
    const at = renderedCentre(layout.items.get(seal.id));
    assert.ok(near(at.x, seal.x, 0.5) && near(at.y, seal.y, 0.5), `${seal.id} centre on its point`);
  }
  assert.ok(near(layout.items.get('me').r, R, 1e-9));
  assert.ok(near(layout.items.get('thadd').r, FRIEND_SCALE * R, 1e-9), 'friend stays 0.8 R');
});

test('(b) Lo Manthang-style round: overlap at the rim, nothing buried, player on top, no spread', () => {
  const seals = [player(100, 200), friend('thadd', 77, 201, 217)]; // gap about 23 < 27.9
  const layout = layoutSeals(seals, S);
  assert.equal(layout.clusters.length, 1);
  const [cluster] = layout.clusters;
  assert.equal(cluster.buriedCount, 0, 'both letters clear, nothing buried');
  assert.equal(cluster.crowded, false, 'two seals with gap above half the radii sum are not a crowd');
  assert.ok(near(layout.items.get('thadd').r, FRIEND_SCALE * R, 1e-9));
  assert.ok(layout.items.get('me').order > layout.items.get('thadd').order, 'player above the friend');
  for (const seal of seals) {
    const at = renderedCentre(layout.items.get(seal.id));
    assert.ok(near(at.x, seal.x) && near(at.y, seal.y));
  }
  assert.equal(spreadAll(layout).size, 0, 'no buried seal, so a tap does not spread');
  assert.equal(cluster.top, 'me');
});

test('(c) after any tap spread every pair keeps its true left-right and top-bottom order', () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  let spreads = 0;
  for (let run = 0; run < 300; run++) {
    const n = 2 + Math.floor(rand() * 6);
    const seals = [];
    for (let i = 0; i < n; i++) {
      const x = 200 + (rand() - 0.5) * 40;
      const y = 300 + (rand() - 0.5) * 40;
      if (seals.some((s) => Math.hypot(s.x - x, s.y - y) < 2.5)) continue; // coincident guesses have no order
      seals.push(i === 0 && rand() < 0.7 ? player(x, y) : friend(`f${i}`, x, y, rand() * 1000, `n${i}`));
    }
    const layout = layoutSeals(seals, S);
    const moved = spreadAll(layout);
    if (moved.size) spreads++;
    const at = (seal) => moved.get(seal.id) || { x: seal.x, y: seal.y };
    for (const a of seals) {
      for (const b of seals) {
        const ca = layout.items.get(a.id).cluster;
        if (a === b || ca < 0 || ca !== layout.items.get(b.id).cluster) continue;
        assert.equal(Math.sign(at(a).x - at(b).x), Math.sign(a.x - b.x), 'left-right order kept');
        assert.equal(Math.sign(at(a).y - at(b).y), Math.sign(a.y - b.y), 'top-bottom order kept');
      }
    }
    for (const seal of seals) {
      const to = moved.get(seal.id);
      if (to) assert.ok(Math.hypot(to.x - seal.x, to.y - seal.y) <= SPREAD_CAP_R * R + 1e-6, 'no seal moves more than 5 R');
      if (seal.role === 'player') assert.ok(!moved.has(seal.id), 'the player never moves');
    }
  }
  assert.ok(spreads > 20, `the generator exercised the spread (${spreads})`);
});

test('shrink only in a real crowd: three or more, or a pair closer than half the radii sum', () => {
  const crowd3 = layoutSeals([player(100, 100), friend('a', 112, 100), friend('b', 100, 114)], S);
  assert.equal(crowd3.clusters[0].crowded, true);
  assert.ok(near(crowd3.items.get('a').r, CROWD_SCALE * R, 1e-9));
  assert.ok(near(crowd3.items.get('me').r, R, 1e-9), 'the player stays R');
  const tight = layoutSeals([player(100, 100), friend('a', 108, 100)], S); // gap 8 < 0.5 * 27.9
  assert.equal(tight.clusters[0].crowded, true);
  assert.ok(near(tight.items.get('a').r, 0.65 * R, 1e-9));
  const loose = layoutSeals([player(100, 100), friend('a', 124, 100)], S); // overlap, gap 24 > 13.95
  assert.equal(loose.clusters[0].crowded, false);
  assert.ok(near(loose.items.get('a').r, 0.8 * R, 1e-9));
  const apart = layoutSeals([player(100, 100), friend('a', 130, 100)], S);
  assert.equal(apart.clusters.length, 0);
});

test('layering: friends farthest at the bottom, ties by name, the player above every friend, chip raises a friend', () => {
  const seals = [friend('b', 0, 0, 300, 'Bea'), friend('a', 4, 0, 300, 'Ada'), friend('near', 8, 0, 50, 'Cy'), friend('far', 12, 0, 900, 'Dee'), player(6, 0)];
  const base = layoutSeals(seals, S);
  assert.deepEqual(base.stack, ['far', 'b', 'a', 'near', 'me']);
  const raised = layoutSeals(seals, S, { raised: 'far' });
  assert.deepEqual(raised.stack, ['b', 'a', 'near', 'far', 'me'], 'raised to the top of the friends, still under the player');
  const orders = raised.stack.map((id) => sealRenderOrder(raised.items.get(id), 4));
  orders.forEach((order, i) => { if (i) assert.ok(order >= orders[i - 1]); });
  assert.ok(orders[3] < 9 && orders[4] === 9 && orders[0] > 7, 'answer halo 7 below, player 9, answer dot 14 above');
});

test('buried badge: the topmost seal of the cluster carries +N at (0.7 R, -0.7 R)', () => {
  const layout = layoutSeals([player(100, 100), friend('a', 103, 100, 10), friend('b', 100, 104, 20), friend('c', 98, 98, 30)], S);
  const [cluster] = layout.clusters;
  assert.equal(cluster.top, 'me');
  assert.equal(cluster.buriedCount, 3, 'the player covers all three centres');
  const at = badgeCentre(layout.items.get('me'), R);
  assert.ok(near(at.x - 100, 0.7 * R, 1e-9) && near(at.y - 100, -0.7 * R, 1e-9));
  const none = layoutSeals([player(100, 100), friend('a', 123, 100)], S);
  assert.equal(none.clusters[0].buriedCount, 0, 'no badge without a buried seal');
});

test('spread: p = a + k (p0 - a) about the player, with a 4 pt gap', () => {
  const layout = layoutSeals([player(100, 100), friend('a', 104, 100, 10), friend('b', 100, 96, 20)], S);
  const to = spreadTargets(layout, layout.clusters[0]);
  const a = to.get('a');
  const b = to.get('b');
  assert.ok(a.x > 104 && a.y === 100, 'moves along its own bearing from the player');
  const k = (a.x - 100) / 4;
  assert.ok(near(b.y - 100, -4 * k, 1e-9), 'one uniform factor about the player');
  const gap = (a.x - 100) - R - layout.items.get('a').r;
  assert.ok(gap >= SPREAD_GAP_PT - 1e-9, `gap ${gap}`);
  // Without the player the anchor is the cluster centroid.
  const two = layoutSeals([friend('a', 100, 100, 1), friend('b', 110, 100, 2)], S);
  const t2 = spreadTargets(two, two.clusters[0]);
  assert.ok(near((t2.get('a').x + t2.get('b').x) / 2, 105, 1e-9));
  const need = two.items.get('a').r + two.items.get('b').r + SPREAD_GAP_PT;
  assert.ok(t2.get('b').x - t2.get('a').x >= Math.min(need, 2 * 5 * R) - 1e-9);
});

test('spread: guesses within 2 pt come apart on a 1 pt circle, the same way every time', () => {
  const seals = [friend('x', 100, 100, 5, 'Zed'), friend('y', 100.5, 100, 5, 'Amy'), friend('z', 100, 100.5, 1, 'Moe')];
  const layout = layoutSeals(seals, S);
  const to = spreadTargets(layout, layout.clusters[0]);
  assert.equal(to.size, 3);
  const xs = new Set([...to.values()].map((p) => `${p.x.toFixed(6)},${p.y.toFixed(6)}`));
  assert.equal(xs.size, 3, 'three distinct places');
  const again = spreadTargets(layoutSeals(seals, S), layout.clusters[0]);
  for (const [id, p] of to) assert.deepEqual(again.get(id), p);
  // Nearest friend (z) takes the first slot, due north of the shared point.
  assert.ok(to.get('z').y < to.get('x').y || to.get('z').y < to.get('y').y);
});

test('pulse is 1.0 to 1.15 to 1.0 over 300 ms and the spread eases out', () => {
  assert.equal(pulseScale(-1), 1);
  assert.equal(pulseScale(0), 1);
  assert.ok(near(pulseScale(150), 1.15, 1e-9));
  assert.equal(pulseScale(300), 1);
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.ok(easeOut(0.5) > 0.5);
});

test('removed: no slot layout, fan, tab, or proximity offset remains in the source', () => {
  const pin = read('src/globe/pin.js');
  const friends = read('src/modes/daily-friends.js');
  for (const text of [pin, friends]) {
    assert.doesNotMatch(text, /friend-stack|screen-displacement|clusterOffset|stackOffset|stackMode|friendStacks|FAN_RING/);
  }
  assert.doesNotMatch(pin, /capScreenDisplacement|hasVisiblePinCluster|visibleFriendStackGroups/);
  assert.match(pin, /resolveVisiblePinClusters\(dt = 0\)/);
  assert.match(read('src/main.js'), /resolveVisiblePinClusters\(dt\)/);
});

test('friend reveal framing hands the solver unit vectors for the answer and every true point (giant-disc regression)', async () => {
  // The old call passed v.answer / v.localGuess ({lat, lng}) straight to the
  // solver: NaN yaw/pitch and dist 14, so the globe and pins vanished and only
  // the atmosphere disc was left (Sean, 2026-12-22).
  const dailyFriends = read('src/modes/daily-friends.js');
  const call = dailyFriends.match(/frameAnswerCenteredRevealPoints\(([\s\S]*?)\n\s*\);/)[1];
  assert.match(call, /latLngToVec3\(v\.answer\.lat, v\.answer\.lng\)/);
  assert.match(call, /v\.localGuess[\s\S]*latLngToVec3\(guess\.lat, guess\.lng\)/);
  assert.doesNotMatch(call, /^\s*v\.answer,/);
  // Framing no longer waits on a cluster: every reveal with friends frames the true points.
  const frame = dailyFriends.slice(dailyFriends.indexOf('function frameFriends'), dailyFriends.indexOf('function mountStrip'));
  assert.doesNotMatch(frame, /hasVisiblePinCluster|spreadVec/);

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
  const bad = solveAnswerCenteredRevealFraming({ ...base, answer: toledo, guesses });
  assert.ok(Number.isNaN(bad.yaw) && bad.dist === 14);
});
