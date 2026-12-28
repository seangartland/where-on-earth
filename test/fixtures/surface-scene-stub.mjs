// Stand-in for src/globe/scene.js in node: real three math objects (camera,
// globe group, raycasting) with a renderer whose only job is to count calls.
import * as THREE from 'three';
import { DEG, FOV } from '../../src/core/config.js';
import { state } from '../../src/core/state.js';

export const latLngToVec3 = (lat, lng, r = 1, out = new THREE.Vector3()) => {
  const phi = (lng + 180) * DEG;
  const la = lat * DEG;
  return out.set(-Math.cos(phi) * Math.cos(la) * r, Math.sin(la) * r, Math.sin(phi) * Math.cos(la) * r);
};
export const pointers = new Map();
export const radPerPx = () => (2 * (state.dist - 1) * Math.tan((FOV / 2) * DEG)) / state.viewH;

export const canvas = {
  getBoundingClientRect: () => ({ width: 400, height: 800 }),
  addEventListener() {},
};
export const camera = new THREE.PerspectiveCamera(FOV, 400 / 800, 0.0001, 100);
export const globe = new THREE.Group();

export const rendererCalls = { copy: 0, copies: [] };
export const renderer = {
  capabilities: { maxTextureSize: 4096, getMaxAnisotropy: () => 1 },
  properties: { get: () => ({}) },
  state: { bindTexture() {} },
  getContext: () => ({ isContextLost: () => true }),
  getRenderTarget: () => null,
  getClearColor: () => {},
  getClearAlpha: () => 0,
  setRenderTarget() {},
  setClearColor() {},
  clear() {},
  copyTextureToTexture(src, dst, region, pos) {
    rendererCalls.copy++;
    rendererCalls.copies.push({ x: pos.x, y: pos.y });
  },
};

// Place the camera/globe the way main.js's frame() does.
export function aimCamera(yaw, pitch, dist) {
  camera.aspect = 400 / 800;
  camera.updateProjectionMatrix();
  camera.position.set(0, 0, dist);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch);
  globe.quaternion.multiplyQuaternions(qx, qy);
  globe.updateMatrixWorld(true);
}
