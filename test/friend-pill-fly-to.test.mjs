import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePointCenteredFraming, nextCenteredFriend, projectUnderView } from '../src/globe/reveal-framing.js';

const DEG = Math.PI / 180;
const base = {
  safeTop: 120, safeBottom: 420, viewW: 390, viewH: 844, fov: 36, deg: DEG,
  pitchLimit: 75 * DEG, sceneMinDist: 1.32, currentYaw: 0, currentPitch: 0,
};
function latLngToVec3(lat, lng) {
  const phi = (lng + 180) * DEG;
  const la = lat * DEG;
  return { x: -Math.cos(phi) * Math.cos(la), y: Math.sin(la), z: Math.sin(phi) * Math.cos(la) };
}
const landing = (point, r) => projectUnderView(point, r.yaw, r.pitch, r.dist, base.viewW, base.viewH, base.fov, DEG);

test('a point already centred stays put when solved again from its own view', () => {
  const point = latLngToVec3(0, 0);
  const first = solvePointCenteredFraming({ point, dist: 2.1, ...base });
  const again = solvePointCenteredFraming({ point, dist: 2.1, ...base, currentYaw: first.yaw, currentPitch: first.pitch });
  assert.ok(Math.abs(again.yaw - first.yaw) < 1e-9);
  assert.ok(Math.abs(again.pitch - first.pitch) < 1e-9);
});

test('a far-side point is turned to face the camera, centred in the strip', () => {
  const point = latLngToVec3(-20, 175);
  const r = solvePointCenteredFraming({ point, dist: 2.1, ...base });
  const p = landing(point, r);
  assert.ok(p.facing);
  assert.ok(Math.abs(p.x - base.viewW / 2) < 1);
  assert.ok(Math.abs(p.y - (base.safeTop + base.safeBottom) / 2) < 1);
});

test('yaw takes the shortest turn from the current view', () => {
  const turns = 10 * 2 * Math.PI;
  const r = solvePointCenteredFraming({ point: latLngToVec3(10, 20), dist: 2.1, ...base, currentYaw: turns });
  assert.ok(Math.abs(r.yaw - turns) <= Math.PI + 1e-9);
});

test('distance respects the scene minimum and the maximum', () => {
  const point = latLngToVec3(30, 40);
  assert.equal(solvePointCenteredFraming({ point, dist: 0.5, ...base }).dist, base.sceneMinDist);
  assert.equal(solvePointCenteredFraming({ point, dist: 99, ...base }).dist, 14);
  assert.equal(solvePointCenteredFraming({ point, dist: 2.1, ...base }).dist, 2.1);
});

test('pitch respects the limit, even for points near the poles', () => {
  for (const lat of [89, -89, 80, -80]) {
    for (const lng of [-170, -60, 0, 90, 170]) {
      const r = solvePointCenteredFraming({ point: latLngToVec3(lat, lng), dist: 2.1, ...base });
      assert.ok(Math.abs(r.pitch) <= base.pitchLimit + 1e-12, `${lat},${lng}`);
      assert.ok(Number.isFinite(r.yaw) && Number.isFinite(r.pitch));
    }
  }
});

test('centred friend toggles on, switches, and clears', () => {
  let c = null;
  c = nextCenteredFriend(c, 'a');
  assert.equal(c, 'a');
  c = nextCenteredFriend(c, 'b');
  assert.equal(c, 'b');
  c = nextCenteredFriend(c, 'b');
  assert.equal(c, null);
  assert.equal(nextCenteredFriend(c, 'b'), 'b');
});
