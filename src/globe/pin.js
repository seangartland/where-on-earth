// ---------------------------------------------------------------------------
// Pins and view interaction (refactor Phase 5): the pin meshes, placing the
// guess pin, and the drag, fling, pinch and wheel model of the globe view.
// initPin(host) builds the pins and wires the input at the spot these
// sections used to run. The host supplies the Lock in button and the
// post-game review's tap target, which live above the globe, and the reveal
// and outline line materials that resize() keeps at the canvas resolution.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { contrastTextColor, dimSealColor, isFocusedFriend } from '../account/seal-palette.js';
import { drawInkColor, ownDrawSealInitials } from '../game/draw-ink.js';
import { BADGE_KIND, badgeStyle } from './badge-style.js';
import { DEG, FOV, MIN_DIST, PITCH_LIMIT, MAX_SPIN, TAP_MAX_MS, GUESS_TAP_MAX_MS, TAP_MAX_MOVE } from '../core/config.js';
import { clamp } from '../core/math.js';
import { prefersReducedMotion, answerPing, ANSWER_PING, stampScale } from './reveal-beats.js';
import { state, viewInputLocked } from '../core/state.js';
import {
  ANSWER_COLOR, latLngToVec3, vec3ToLatLng, setGlobeQuaternion, canvas, hud, renderer, camera, globe, pointers, radPerPx, projectToScreen,
} from './scene.js';
import { outlineMaterials, pauseDailyPrefetch, prioritizeInsetZoom } from './surface.js';
import { traceMark } from './zoom-trace.js';
import { gestureStart, gestureEnd } from './zoom-frame-trace.js';
import {
  layoutSeals, spreadTargets, sealRenderOrder, badgeCentre, easeOut, pulseScale,
  renderedCentre, SPREAD_MS, FRIEND_SCALE, RIM_PT, PULSE_MS,
  applyBullseye, burstFrame, ringSpriteSpec, BULLSEYE_RING_PT, FRIEND_BADGE_PT, FRIEND_BADGE_OFFSET_PT, RING_TEX_HALF, RING_TEX_RADIUS,
} from './seal-layout.js';

const pointerFine = () => window.matchMedia('(pointer: fine)').matches;

let host = null;
let guessBadgeTex;
let sealIds = 0;
let capGeometry;
let stemGeometry;
export let pins;
export let correctPin;
const allPins = new Set();

// Marker artwork is deliberately screen-led.  Geography still determines its
// position, but a seal remains legible from globe to city view instead of
// inflating with the map.  The narrow 26–34px band is the presentation spec.
export function screenSealPixels(dist, maxDist) {
  const progress = clamp((maxDist - dist) / Math.max(maxDist - MIN_DIST, 0.01), 0, 1);
  return 26 + progress * 8;
}

// `Sprite.scale` describes the full texture canvas, while the presentation
// sizes describe the visible seal. Keep that transparent canvas padding from
// silently shrinking a role's rendered size.
export function badgeDrawnFraction(kind) {
  if (kind === BADGE_KIND.ANSWER) return 120 / 128; // 6px inset plus 4px stroke
  if (kind === BADGE_KIND.MEDALLION) return 116 / 128; // outer cream-rim disc
  return 1;
}

// ---------------------------------------------------------------------------
// Pin
// ---------------------------------------------------------------------------
// round (1-5) adds a number disc to the badge for the post-game review;
// a friend badge carries the friend's initial as its text
export function makeBadgeTexture(kind, round = 0, text = '', discColor, dim = false) {
  if (kind === 'friend') return makeMedallionTexture(text, discColor, dim);
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 72;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(3,10,22,.88)';
  g.strokeStyle = '#fff';
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(4, 4, 152, 64, 30);
  g.fill();
  g.stroke();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let x = 80;
  if (round) {
    g.beginPath();
    g.arc(36, 36, 21, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(3,10,22,1)';
    g.font = 'bold 30px sans-serif';
    g.fillText(String(round), 36, 38);
    g.fillStyle = '#fff';
    x = 102;
  }
  g.font = kind === 'answer' ? 'bold 42px sans-serif' : `bold ${round ? 25 : 29}px sans-serif`;
  g.fillText(text || (kind === 'answer' ? '\u2713' : 'YOU'), x, 38);
  return badgeTexture(c);
}

// The local pin deliberately uses the mirrored Sketch identity: it avoids a
// second profile request and keeps the globe, seal, and drawing line in sync.
export function makeOwnBadgeTexture(round = 0) {
  const initials = ownDrawSealInitials();
  return initials ? makeMedallionTexture(round ? String(round) : initials, drawInkColor()) : makeBadgeTexture('guess', round);
}

// This is passed into Pin rather than inferred from its canvas texture: a
// signed-out local player keeps the legacy tinted YOU pill.
export function ownBadgeKind() {
  return ownDrawSealInitials() ? BADGE_KIND.MEDALLION : BADGE_KIND.PILL;
}

// The answer carries no badge at all: the white glowing pin alone marks it
// (Sean, 2026-12-21: drop the square badge altogether).

// A friend's initial medallion: a square texture holding a filled disc with a
// light rim and a bold initial. Without a seal disc, the white fill takes the
// sprite tint and keeps the dark backing. A seal disc carries its own fill,
// cream initials, and a cream rim so it reads on any terrain.
//
// `dim` is the unfocused friend (pin glow treatment): the fill is the identity
// colour mixed 65 percent toward the app navy (opaque, same hue), the cream rim
// is drawn at opacity 0.55 and the initial is white at 0.85. Nothing here is
// translucent over the map except the thin rim, so overlapping friends stack
// cleanly and the disc reads the same on any ground.
function makeMedallionTexture(text, discColor, dim = false) {
  const dimmed = Boolean(dim && discColor);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fillStyle = discColor ? `rgba(246,237,216,${dimmed ? 0.95 * 0.55 : 0.95})` : 'rgba(3,10,22,.9)';
  g.fill();
  g.beginPath();
  // A seal disc carries a cream rim of RIM_PT (1.5 pt).  The painted disc is
  // 116 px across and renders S pt wide, so 1 px = S / 116 pt; the texture is
  // fixed, so the rim is exact at S = 30 and within 0.2 pt across 26 to 34.
  g.arc(64, 64, discColor ? 58 - (RIM_PT / (30 / 116)) : 51, 0, Math.PI * 2);
  g.fillStyle = dimmed ? dimSealColor(discColor) : discColor || '#fff';
  g.fill();
  g.fillStyle = discColor ? contrastTextColor(discColor, '#f6edd8', '#21152f') : '#1a1206';
  if (dimmed) g.fillStyle = 'rgba(255,255,255,.85)';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = discColor && text.length === 2 ? '900 52px sans-serif' : '900 72px sans-serif';
  g.fillText(text, 64, 69);
  return badgeTexture(c);
}

function badgeTexture(c) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

const CAP_RADIUS = 0.075; // angular radius of the pulse rings at zoom scale 1

const REST_H = 0.072;
const DROP_H = 0.34;
export const LAND_T = 0.36;

export class Pin {
  constructor({ color = drawInkColor(), badge = guessBadgeTex, answer = false, own = false, round = 0, badgeKind = answer ? BADGE_KIND.ANSWER : BADGE_KIND.PILL } = {}) {
    // The cap/stem shader uniforms take a THREE.Color: a hex string reaches
    // gl.uniform3fv and throws, killing the render loop on the pin's first
    // frame. drawInkColor() returns a string, so normalize here, the one
    // place every pin colour passes through.
    this.color = color?.isColor ? color : new THREE.Color(color);
    color = this.color;
    this.isAnswer = answer;
    this.isOwn = own;
    this.round = round;
    this.badgeKind = badgeKind;
    this.badgeStyle = badgeStyle(badgeKind);
    this.root = new THREE.Group();
    this.root.visible = false;
    this.tip = new THREE.Group();
    this.tip.position.set(0, 1, 0);
    this.root.add(this.tip);

    this.capMat = new THREE.ShaderMaterial({
      uniforms: {
        uT: { value: 0 },
        uRadius: { value: CAP_RADIUS },
        uOpacity: { value: 1 },
        uColor: { value: color },
        uPulse: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uT;
        uniform float uRadius;
        uniform float uOpacity;
        uniform vec3 uColor;
        uniform float uPulse;
        varying vec3 vPos;
        void main() {
          float r = acos(clamp(normalize(vPos).y, -1.0, 1.0)) / uRadius;
          if (r > 1.0) discard;
          float since = uT - ${LAND_T.toFixed(3)};
          float landed = step(0.0, since);
          since = max(since, 0.0);
          float a = 0.0;
          a += exp(-r * r * 140.0) * 0.9 * landed;           // contact point
          a += exp(-r * r * 14.0) * 0.16 * landed;           // soft pool
          float on = smoothstep(0.15, 0.7, since) * uPulse;
          for (int i = 0; i < 2; i++) {                      // repeating pulse rings
            float p = fract(since * 0.48 + float(i) * 0.5);
            float rr = 0.06 + p * 0.9;
            float w = 0.022 + p * 0.05;
            a += pow(1.0 - p, 2.0) * smoothstep(w, 0.0, abs(r - rr)) * 0.7 * on;
          }
          float s = clamp(since / 0.85, 0.0, 1.0);           // landing shockwave
          float sr = 1.0 - pow(1.0 - s, 3.0);
          a += pow(1.0 - s, 2.0) * smoothstep(0.06, 0.0, abs(r - sr * 0.97)) * 1.3 * landed;
          a *= smoothstep(1.0, 0.82, r) * uOpacity;
          vec3 col = mix(uColor, vec3(1.0, 0.97, 0.9), exp(-r * r * 160.0));
          gl_FragColor = vec4(col * a, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cap = new THREE.Mesh(capGeometry, this.capMat);
    this.cap.renderOrder = 3;
    this.root.add(this.cap);

    this.stemMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color }, uOpacity: { value: 1 } },
      vertexShader: /* glsl */ `
        varying float vY;
        void main() {
          vY = uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vY;
        void main() {
          float a = mix(0.25, 0.95, vY) * uOpacity;
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.95, 0.85), vY * 0.5) * a, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stem = new THREE.Mesh(stemGeometry, this.stemMat);
    this.stem.renderOrder = 4;
    this.tip.add(this.stem);

    // The answer dot is untextured geometry: the old additive canvas sprites
    // produced dark, stippled fringes on some mobile/WebGL compositors.
    // 48x32 segments: at 16x10 the sphere silhouette showed hard facets
    // when zoomed in (Sean, 2026-11-10). A dozen pins at most, so the
    // extra triangles cost nothing.
    // There is no halo or aura on any pin (pin glow treatment, 2026-12-24): the
    // player's own pin reads by contrast with the dimmed friends, the answer by
    // its dark ring.
    this.core = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.MeshBasicMaterial({ color: answer ? '#ffffff' : '#f6edd8', depthWrite: false }),
    );
    this.badge = badge ? new THREE.Sprite(new THREE.SpriteMaterial({
      map: badge,
      color: this.badgeStyle.materialColor || color,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })) : null;
    // The player's own medallion carries one contact shadow, 0 1px 3px
    // rgba(0,0,0,.45), baked into this sprite so the 1 pt drop is screen-down.
    this.shadow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeContactShadowTexture(), color: '#ffffff', transparent: true, depthTest: false, depthWrite: false,
    }));
    this.shadow.visible = false;
    // The plain answer dot's marks (never on a bullseye): a dark ring drawn
    // directly outside the white dot, and the one-shot reveal ping (a white
    // ring over a navy casing). Both are the shared ring texture, tinted.
    const markSprite = (color) => new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(3), color, transparent: true, depthTest: false, depthWrite: false }));
    this.answerDarkRing = markSprite(ANSWER_NAVY);
    this.answerPingCasing = markSprite(ANSWER_NAVY);
    this.answerPing = markSprite('#ffffff');
    for (const mark of [this.answerDarkRing, this.answerPingCasing, this.answerPing]) mark.visible = false;
    // A collapsed friend group retains two real medallions and adds this
    // compact count chip to the front one.  It is deliberately part of Pin
    // presentation rather than a third geographic pin.
    this.stackChip = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeStackChipTexture(), color: '#ffffff', transparent: true,
      depthTest: false, depthWrite: false,
    }));
    this.stackChip.visible = false;
    // Bullseye rings (seal-layout.js, bullseyeState): `bullseyeRing` is the
    // static white ring on the answer point (R + 4 pt, 3 pt), `burstRing` its
    // one-shot burst, `friendRing` a friend's bullseye badge (R_friend + 2 pt).
    const ringSprite = () => new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(3), color: '#ffffff', transparent: true, depthTest: false, depthWrite: false }));
    this.bullseyeRing = ringSprite();
    this.burstRing = ringSprite();
    this.friendRing = ringSprite();
    for (const ring of [this.bullseyeRing, this.burstRing, this.friendRing]) ring.visible = false;
    this.bullseyeRing.renderOrder = this.burstRing.renderOrder = 8.95; // over friends, under the medallion (9)
    this.tip.add(this.bullseyeRing, this.burstRing, this.friendRing);
    this.core.renderOrder = 5;
    // Layer order, bottom to top: map, line, friends (8 to 8.9), own medallion
    // (9, its shadow just under), answer dot (14) plus dark ring, reveal ping.
    this.shadow.renderOrder = 8.98;
    this.answerDarkRing.renderOrder = 13.5;
    this.answerPingCasing.renderOrder = 14.5;
    this.answerPing.renderOrder = 14.6;

    this.stackChip.renderOrder = 16; // the "+N" badge is the topmost layer
    this.tip.add(this.shadow, this.answerDarkRing, this.answerPingCasing, this.answerPing, this.core, this.stackChip);
    if (this.badge) this.tip.add(this.badge);
    if (answer) {
      // The correct location is the top layer: it draws after every other
      // pin and badge so it stays visible beyond them (Sean, 2026-12-21).
      // The core joins the transparent pass, or it would still render
      // underneath the badge sprites no matter its render order.  The dot
      // draws above every seal (8 to 9.9).
      this.cap.renderOrder = 11;
      this.stem.renderOrder = 12;
      this.core.renderOrder = 14;
      this.core.material.transparent = true;
    }

    this.t = 0;
    // Seconds to fade the badge and stem in. Friends set this from the friends
    // beat (reveal-beats.js); 0 means at once (reduced motion).
    this.appearDur = 0.14;
    this.state = 'idle'; // idle | live | out
    this.outT = 0;
    this.dim = 1; // target opacity multiplier (review mode dims unselected rounds)
    this.dimNow = 1;
    // A resolver may lift a seal away from its geographic point. This is in
    // CSS screen points, not globe units: the root stays anchored at the true
    // point and update() projects this nudge back into the pin's local space.
    this.spreadVec = new THREE.Vector2(); // the open tap spread, true point -> seal centre
    this.spreadT = 0; // 0 at rest, 1 fully spread (220 ms ease-out)
    this.sealId = ++sealIds;
    this.sealName = ''; // friend name, the tie-break of the layering and the spread order
    this.sealScale = answer || own ? 1 : FRIEND_SCALE; // set per frame by the layout (0.8 R, 0.65 R in a crowd)
    this.badgeOrder = own ? 9 : 8;
    this.pulseAt = -Infinity;
    this.stackChipCount = 0; // the "+N" buried count (0 hides the badge)
    this.stackChipAt = new THREE.Vector2(); // badge centre offset from the seal centre, in R units
    this.inCluster = false;
    this.scoredBullseye = false; // set by the reveal from isScoringBullseye (the player's own pin)
    this.friendBullseye = false; // a friend whose guess scored a bullseye: ring badge, never moves
    this.snapVec = new THREE.Vector2(); // Bullseye state only: true point -> answer point, in points
    this.bullseyeMode = null; // on the answer pin: 'snap' | 'guard' | null
    this.bullseyeRingRadius = 0; // points
    this.burstAt = null; // performance.now() when the one-shot burst started
    allPins.add(this);
  }

  // Swaps the tint without touching the shared answer color object.
  setColor(color, core = this.isAnswer ? '#ffffff' : '#f6edd8') {
    if (!color?.isColor) color = new THREE.Color(color);
    this.capMat.uniforms.uColor.value = color;
    this.stemMat.uniforms.uColor.value = color;
    this.core.material.color.set(core);
    if (this.badge && !this.badgeStyle.materialColor) this.badge.material.color.set(color);
  }

  setAnswerBadgeGold(gold) {
    // The answer badge is gone, so gold has no surface left; the reveal's
    // tier calls land here and change nothing.
    if (!this.isAnswer || !this.badge) return;
  }

  drop(normal) {
    this.root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    this.root.visible = true;
    this.state = 'live';
    this.t = 0;
    this.burstAt = null; // the burst is one shot per landing
  }

  release() {
    if (this.state !== 'live') return;
    this.state = 'out';
    this.outT = 0;
  }

  update(dt, time, scale) {
    if (this.state === 'idle') return;
    this.t += dt;
    let fade = 1;
    let shrink = 1;
    if (this.state === 'out') {
      this.outT += dt;
      const u = clamp(this.outT / 0.28, 0, 1);
      fade = 1 - u * u;
      shrink = 1 - 0.5 * u;
      if (u >= 1) {
        this.state = 'idle';
        this.root.visible = false;
        return;
      }
    }
    this.dimNow += (this.dim - this.dimNow) * (1 - Math.exp(-10 * dt));
    fade *= this.dimNow;

    const t = this.t;
    this.tip.visible = t >= 0; // a staggered drop (t < 0) waits unseen
    let h;
    let flash = 0;
    if (t < LAND_T) {
      const u = t / LAND_T;
      h = DROP_H - (DROP_H - REST_H) * u * u; // gravity fall
    } else {
      const s = t - LAND_T;
      h = REST_H + 0.014 * Math.sin(s * 21) * Math.exp(-s * 8); // springy settle
      flash = Math.exp(-s * 7);
    }
    const appear = this.appearDur > 0 ? clamp(t / this.appearDur, 0, 1) : 1;

    const parentScale = Math.max(scale * shrink, 1e-5);
    this.tip.scale.setScalar(parentScale);
    this.capMat.uniforms.uT.value = t;
    this.capMat.uniforms.uRadius.value = CAP_RADIUS * scale;
    this.capMat.uniforms.uOpacity.value = fade;

    // The seal sits on its true point, not on top of a stem, so the stem is
    // not drawn; the landing cap and pulse rings mark the point.
    this.stem.visible = false;
    this.stem.scale.set(1, h, 1);
    this.stemMat.uniforms.uOpacity.value = appear * fade;

    // The answer has no badge: it is a bare white dot (core) centred on the
    // pin's top, and its footprint is what sits on the screenSealPixels clamp.
    const glow = this.isAnswer && !this.badge;
    if (this.badge) this.badge.position.set(this.badgeStyle.xOffset, h + this.badgeStyle.lift, 0);
    // The seal centre is the screen projection of its guess point (0, 1, 0).
    // Only the landing animation (the fall and settle above REST_H) lifts it
    // off the point, and the tap spread nudges it in screen points.  The
    // projected point is unprojected at its own depth, then the badge's local
    // offset (scaled by the tip) is subtracted so the badge centre lands on it.
    const badgeLocal = glow ? new THREE.Vector3(0, h, 0) : new THREE.Vector3(this.badgeStyle.xOffset, h + this.badgeStyle.lift, 0);
    const rise = Math.max(h - REST_H, 0);
    const trueWorld = new THREE.Vector3(0, 1 + rise, 0)
      .applyQuaternion(this.root.quaternion).applyQuaternion(globe.quaternion);
    const target = trueWorld.clone().project(camera);
    const spread = easeOut(this.spreadT);
    // The only two offsets a seal ever takes: the tap spread (friends) and the
    // Bullseye snap (the player, onto the answer point).
    target.x += (this.spreadVec.x * spread / Math.max(state.viewW, 1)) * 2;
    target.y -= (this.spreadVec.y * spread / Math.max(state.viewH, 1)) * 2;
    target.x += (this.snapVec.x / Math.max(state.viewW, 1)) * 2;
    target.y -= (this.snapVec.y / Math.max(state.viewH, 1)) * 2;
    target.unproject(camera).applyQuaternion(globe.quaternion.clone().invert()).applyQuaternion(this.root.quaternion.clone().invert());
    this.tip.position.copy(target.sub(badgeLocal.clone().multiplyScalar(parentScale)));
    const point = new THREE.Vector3(0, 1, 0).applyQuaternion(this.root.quaternion).applyQuaternion(globe.quaternion);
    // A sprite's apparent size is set by its camera-space depth, not its
    // radial distance from the camera. Using radial distance enlarged review
    // markers away from screen centre; depth keeps the 26–34pt band exact.
    const cameraDepth = Math.max(Math.abs(point.applyMatrix4(camera.matrixWorldInverse).z), 1e-5);
    const sealPx = screenSealPixels(state.dist, state.maxDist);
    const worldPerPx = (2 * cameraDepth * Math.tan((FOV * DEG) / 2)) / Math.max(state.viewH, 1);
    // The answer is a standard 1.0 S marker.  A friend is 0.8 R, or 0.65 R in
    // a crowd (sealScale, set by the layout each frame); a chip tap pulses it.
    const pulse = pulseScale(performance.now() - this.pulseAt);
    const roleScale = (this.isAnswer ? 1 : this.sealScale) * pulse;
    // tip is also scaled for the contact/stem animation; compensate here so
    // the authored seal diameter remains screen-constant.
    // The answer stamps in (0.6 -> 1.05 -> 1.0) over the first beat.
    const reduced = this.isAnswer && prefersReducedMotion();
    const stamp = this.isAnswer ? stampScale(this.t * 1000, reduced) : 1;
    const badgeWidth = (sealPx * worldPerPx * roleScale * stamp) / (parentScale * (this.badge ? badgeDrawnFraction(this.badgeKind) : 1));
    if (this.badge && this.badgeMaps) {
      // A friend draws dimmed unless it is the focused one (a chip tap raised
      // it, and the pill's fly-to keeps it raised); focus clearing dims it again.
      const want = this.badgeMaps.dim && !isFocusedFriend(this.sealId, sealState.raised) ? this.badgeMaps.dim : this.badgeMaps.full;
      if (this.badge.material.map !== want) this.badge.material.map = want;
    }
    if (this.badge) {
      this.badge.scale.set(badgeWidth, badgeWidth * this.badgeStyle.aspect, 1);
      this.badge.material.opacity = appear * fade;
    }
    if (this.badge) this.badge.renderOrder = this.badgeOrder;
    // The "+N" badge: 11 pt text on a dark pill at (0.7 R, -0.7 R) from this
    // seal's centre (R is the player medallion radius, S / 2).
    this.stackChip.visible = this.stackChipCount > 0 && this.tip.visible;
    const pointWidth = (sealPx * worldPerPx) / parentScale; // one S in tip units
    this.stackChip.position.set(
      badgeLocal.x + (this.stackChipAt.x * pointWidth) / 2,
      badgeLocal.y + (-this.stackChipAt.y * pointWidth) / 2,
      0,
    );
    const chipSide = (BADGE_PT / sealPx) * pointWidth;
    this.stackChip.scale.set(chipSide, chipSide, 1);
    this.stackChip.material.opacity = appear * fade;
    // No pin has a halo or aura.  The core is the answer's white dot, a small
    // bright centre (ratio 0.018 : 0.068 of the 1.0 S clamp); tap-spread
    // leaders are drawn by the overlay (seal-leaders).
    // Bullseye snap: the answer's white core is hidden (the ring replaces it).
    this.core.visible = glow && this.bullseyeMode !== 'snap';
    this.core.position.copy(new THREE.Vector3(0, 1 + rise, 0).sub(this.tip.position).multiplyScalar(1 / parentScale));
    this.core.scale.setScalar(glow ? badgeWidth * (0.018 / 0.068) * (1 + flash * 0.25) : badgeWidth * 0.22);
    if (glow) this.core.material.opacity = appear * fade;
    // Bullseye rings.  1 pt = worldPerPx / parentScale in tip units.
    const ptToTip = worldPerPx / parentScale;
    const placeRing = (sprite, radiusPt, strokePt, scaleBy = 1) => {
      const spec = ringSpriteSpec(radiusPt, strokePt);
      const map = ringTexture(spec.strokePx);
      if (sprite.material.map !== map) { sprite.material.map = map; sprite.material.needsUpdate = true; }
      sprite.position.set(badgeLocal.x, badgeLocal.y, 0);
      sprite.scale.setScalar(spec.widthPt * ptToTip * scaleBy);
    };
    const ringOn = this.isAnswer && this.bullseyeMode && this.tip.visible;
    this.bullseyeRing.visible = Boolean(ringOn);
    if (ringOn) {
      placeRing(this.bullseyeRing, this.bullseyeRingRadius, BULLSEYE_RING_PT);
      this.bullseyeRing.material.opacity = appear * fade;
    }
    if (ringOn && this.bullseyeMode === 'snap' && this.burstAt === null && this.t >= LAND_T) this.burstAt = performance.now();
    const burst = ringOn && this.burstAt !== null ? burstFrame(performance.now() - this.burstAt, prefersReducedMotion()) : null;
    this.burstRing.visible = Boolean(burst);
    if (burst) {
      placeRing(this.burstRing, this.bullseyeRingRadius, BULLSEYE_RING_PT, burst.scale);
      this.burstRing.material.opacity = burst.opacity * fade;
    }
    const badgeOn = !this.isAnswer && !this.isOwn && this.friendBullseye && this.tip.visible && this.state === 'live';
    this.friendRing.visible = badgeOn;
    if (badgeOn) {
      placeRing(this.friendRing, (sealPx * roleScale) / 2 + FRIEND_BADGE_OFFSET_PT, FRIEND_BADGE_PT);
      this.friendRing.material.opacity = appear * fade;
      this.friendRing.renderOrder = this.badgeOrder + 0.01; // just over its own medallion
    }
    // The plain answer dot's marks.  A bullseye keeps its shipped white ring and
    // burst and takes neither of these, so the two treatments never stack.
    const dotMarks = glow && !this.bullseyeMode && this.tip.visible;
    const dotRadiusPt = (badgeWidth / ptToTip) * (0.018 / 0.068) * (1 + flash * 0.25);
    this.answerDarkRing.visible = dotMarks;
    if (dotMarks) {
      // 2 pt stroke, its inner edge on the dot's edge: centre line at r + 1 pt.
      placeRing(this.answerDarkRing, dotRadiusPt + ANSWER_DARK_RING_PT / 2, ANSWER_DARK_RING_PT);
      this.answerDarkRing.material.opacity = 0.85 * appear * fade;
    }
    const ping = dotMarks ? answerPing(this.t * 1000, reduced) : null;
    this.answerPing.visible = this.answerPingCasing.visible = Boolean(ping);
    if (ping) {
      const pingRadiusPt = dotRadiusPt * ping.scale;
      placeRing(this.answerPingCasing, pingRadiusPt, ANSWER_PING.strokePt + 2 * ANSWER_PING.casingPt);
      placeRing(this.answerPing, pingRadiusPt, ANSWER_PING.strokePt);
      this.answerPing.material.opacity = this.answerPingCasing.material.opacity = ping.opacity * fade;
    }
    // The own medallion's contact shadow sits under it and moves with it.
    const shadowOn = this.isOwn && this.badgeKind === BADGE_KIND.MEDALLION && Boolean(this.badge) && this.tip.visible;
    this.shadow.visible = shadowOn;
    if (shadowOn) {
      this.shadow.position.copy(this.badge.position);
      this.shadow.scale.setScalar(badgeWidth * (SHADOW_TEX_PX / 128));
      this.shadow.material.opacity = appear * fade;
      this.shadow.renderOrder = this.badgeOrder - 0.02;
    }
  }
}

// ---------------------------------------------------------------------------
// True-point seal layout.  Every seal is drawn on the screen projection of its
// own guess (zero offset at rest).  Each frame this finds the clusters of
// overlapping seals, applies the layering (friends by distance, the player
// above them, the answer dot above all), shrinks friends in a real crowd,
// counts the buried seals, and, for a cluster the user tapped open, spreads
// the friends about one fixed point (seal-layout.js has the geometry).
// ---------------------------------------------------------------------------
function pinScreenCentre(pin) {
  const point = new THREE.Vector3(0, 1, 0).applyQuaternion(pin.root.quaternion);
  return projectToScreen(point, new THREE.Vector3());
}

const _up = new THREE.Vector3(0, 1, 0);
const sealState = { open: new Set(), raised: null, last: null, byId: new Map() };

// Great-circle angle from a guess to the nearest visible answer; 0 with none.
function nearestAnswer(pin, answers) {
  const a = _up.clone().applyQuaternion(pin.root.quaternion);
  let best = null;
  let bestAngle = Infinity;
  for (const answer of answers) {
    const angle = Math.acos(clamp(a.dot(_up.clone().applyQuaternion(answer.root.quaternion)), -1, 1));
    if (angle < bestAngle) { bestAngle = angle; best = answer; }
  }
  return best;
}

function answerDistance(pin, answers) {
  const a = _up.clone().applyQuaternion(pin.root.quaternion);
  let best = Infinity;
  for (const answer of answers) {
    const b = _up.clone().applyQuaternion(answer.root.quaternion);
    best = Math.min(best, Math.acos(clamp(a.dot(b), -1, 1)));
  }
  return Number.isFinite(best) ? best : 0;
}

const isSealPin = (pin) => !pin.isAnswer && pin.badge && pin.root.visible && pin.state === 'live' && pin.t >= 0;

export function resolveVisiblePinClusters(dt = 0) {
  const S = screenSealPixels(state.dist, state.maxDist);
  const answers = [...allPins].filter((pin) => pin.isAnswer && pin.root.visible && pin.state !== 'idle');
  const byId = new Map();
  const seals = [];
  for (const pin of allPins) {
    pin.inCluster = false;
    pin.stackChipCount = 0;
    pin.sealScale = pin.isOwn ? 1 : FRIEND_SCALE;
    pin.snapVec.set(0, 0);
    pin.bullseyeMode = null;
    if (!isSealPin(pin)) continue;
    const c = pinScreenCentre(pin);
    if (!c.facing) continue;
    byId.set(pin.sealId, pin);
    seals.push({ id: pin.sealId, role: pin.isOwn ? 'player' : 'friend', x: c.x, y: c.y, dist: answerDistance(pin, answers), name: pin.sealName });
  }
  // Bullseye state, judged every frame so a zoom change re-judges it.  Only
  // the player's own seal can ever snap (onto the answer point); friends are
  // passed through untouched.  The test is the game's scoring bullseye
  // (pin.scoredBullseye, from isScoringBullseye), never a radius of our own.
  seals.forEach((seal, i) => {
    if (seal.role !== 'player') return;
    const pin = byId.get(seal.id);
    const answerPin = nearestAnswer(pin, answers);
    const ac = answerPin ? pinScreenCentre(answerPin) : null;
    const { seals: [adjusted], bullseye } = applyBullseye([seal], {
      answer: ac?.facing ? { x: ac.x, y: ac.y } : null,
      scoring: pin.scoredBullseye,
      S,
    });
    if (bullseye.mode === 'none') return;
    pin.snapVec.set(adjusted.x - seal.x, adjusted.y - seal.y);
    answerPin.bullseyeMode = bullseye.mode;
    answerPin.bullseyeRingRadius = bullseye.ringRadius;
    seals[i] = adjusted;
  });
  const layout = layoutSeals(seals, S, { raised: byId.has(sealState.raised) ? sealState.raised : null });
  const friendCount = seals.filter((seal) => seal.role !== 'player').length;
  const wanted = new Map(); // pin -> spread vector in points
  const open = new Set();
  for (const item of layout.items.values()) {
    const pin = byId.get(item.id);
    pin.inCluster = item.cluster >= 0;
    pin.sealScale = item.r / (S / 2);
    pin.badgeOrder = sealRenderOrder(item, friendCount);
  }
  for (const cluster of layout.clusters) {
    // The badge: the topmost seal of a cluster with any buried seal.
    if (cluster.buriedCount > 0) {
      const top = byId.get(cluster.top);
      top.stackChipCount = cluster.buriedCount;
      if (top.stackChipShown !== cluster.buriedCount) {
        top.stackChipShown = cluster.buriedCount;
        top.stackChip.material.map = makeStackChipTexture(cluster.buriedCount);
        top.stackChip.material.needsUpdate = true;
      }
      top.stackChipAt.set(0.7, -0.7);
    }
    // A spread stays open only while its cluster still has a buried seal;
    // zoom or camera changes re-run this test every frame.
    if (cluster.buriedCount > 0 && cluster.ids.some((id) => sealState.open.has(id))) {
      cluster.ids.forEach((id) => open.add(id));
      for (const [id, to] of spreadTargets(layout, cluster)) {
        const item = layout.items.get(id);
        wanted.set(byId.get(id), { x: to.x - item.x, y: to.y - item.y });
      }
    }
  }
  sealState.open = open;
  sealState.last = layout;
  sealState.byId = byId;
  const reduced = prefersReducedMotion();
  for (const pin of allPins) {
    const want = wanted.get(pin);
    if (want) pin.spreadVec.set(want.x, want.y);
    const goal = want ? 1 : 0;
    const step = reduced || dt <= 0 ? 1 : dt * 1000 / SPREAD_MS;
    pin.spreadT = goal > pin.spreadT ? Math.min(goal, pin.spreadT + step) : Math.max(goal, pin.spreadT - step);
    if (pin.spreadT === 0) pin.spreadVec.set(0, 0);
  }
  updateLeaders(layout, byId);
}

// A tap at (x, y) in canvas points.  A cluster with a buried seal spreads (or
// collapses if already open); returns true when the tap was consumed.  Any
// other tap returns false, and the caller selects the topmost seal as before.
export function tapSealCluster(x, y) {
  const { last: layout, byId } = sealState;
  if (!layout) return false;
  // Hit-test where each seal is drawn now: a spread seal is off its point.
  const hit = layout.clusters.find((cluster) => cluster.ids.some((id) => {
    const item = layout.items.get(id);
    const pin = byId.get(id);
    const at = renderedCentre(item, pin.spreadVec, pin.spreadT);
    return Math.hypot(at.x - x, at.y - y) <= item.r;
  }));
  if (!hit || hit.buriedCount === 0) {
    sealState.open = new Set(); // a tap off the cluster collapses any open spread
    return false;
  }
  const wasOpen = hit.ids.some((id) => sealState.open.has(id));
  sealState.open = new Set(sealState.open);
  hit.ids.forEach((id) => (wasOpen ? sealState.open.delete(id) : sealState.open.add(id)));
  return true;
}

// A friend chip tap: raise that friend's seal to the top of the friends and
// pulse it once.  Nothing moves.  Reduced motion skips the pulse.
export function raiseFriendSeal(pin) {
  sealState.raised = pin.sealId;
  if (!prefersReducedMotion()) pin.pulseAt = performance.now();
}

export function sealPulseMs() { return PULSE_MS; }

// Focus ends (the fly-to went back to the full framing, or the friends were
// cleared): the raised friend returns to dimmed.
export function clearFriendFocus() { sealState.raised = null; }

// Leaders for an open spread: a 3 pt white dot with a 1 pt dark outline at
// each true point, and a 1.5 pt white line (70 percent) from the dot to the
// seal's rim.  Drawn in an SVG over the canvas, in canvas points.
let leaderSvg = null;
function leaderLayer() {
  if (leaderSvg) return leaderSvg;
  leaderSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  leaderSvg.setAttribute('aria-hidden', 'true');
  leaderSvg.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';
  canvas.after(leaderSvg);
  return leaderSvg;
}

function updateLeaders(layout, byId) {
  const moving = [...byId.values()].filter((pin) => pin.spreadT > 0 && pin.spreadVec.lengthSq() > 0);
  if (!moving.length && !leaderSvg) return;
  const svg = leaderLayer();
  const parts = [];
  for (const pin of moving) {
    const item = layout.items.get(pin.sealId);
    const { x: cx, y: cy } = renderedCentre(item, pin.spreadVec, pin.spreadT);
    const dx = cx - item.x;
    const dy = cy - item.y;
    const length = Math.hypot(dx, dy);
    if (length > item.r) {
      const ex = cx - (dx / length) * item.r;
      const ey = cy - (dy / length) * item.r;
      parts.push(`<line x1="${item.x}" y1="${item.y}" x2="${ex}" y2="${ey}" stroke="#fff" stroke-opacity="0.7" stroke-width="1.5" stroke-linecap="round"/>`);
    }
    // 3 pt white dot (r 1.5) inside a 1 pt dark outline (ring at r 2).
    parts.push(`<circle cx="${item.x}" cy="${item.y}" r="2" fill="none" stroke="rgba(3,10,22,.9)" stroke-width="1"/><circle cx="${item.x}" cy="${item.y}" r="1.5" fill="#fff"/>`);
  }
  svg.innerHTML = parts.join('');
}

// White ring textures for the bullseye ring and the friend badge, cached by
// stroke width in texture px (seal-layout.js ringSpriteSpec sizes the sprite).
const ringTextures = new Map();
function ringTexture(strokePx) {
  if (!ringTextures.has(strokePx)) {
    const c = document.createElement('canvas');
    c.width = c.height = RING_TEX_HALF * 2;
    const g = c.getContext('2d');
    g.strokeStyle = '#fff';
    g.lineWidth = strokePx;
    g.beginPath();
    g.arc(RING_TEX_HALF, RING_TEX_HALF, RING_TEX_RADIUS, 0, Math.PI * 2);
    g.stroke();
    ringTextures.set(strokePx, badgeTexture(c));
  }
  return ringTextures.get(strokePx);
}

// The distance chip reads "Bullseye · <distance>" for a scoring bullseye, in
// the snap and the screen-guard states alike (the state only moves the ring).
export function revealIsScoringBullseye() {
  return state.activePin >= 0 && Boolean(pins?.[state.activePin]?.scoredBullseye);
}

// The own medallion's contact shadow, 0 1px 3px rgba(0, 0, 0, 0.45): a dark
// disc offset 1 pt down and blurred 3 pt, drawn on a canvas 1.5x the badge
// texture so the blur is not clipped.  The painted medallion disc is 116 px for
// S = 30 pt, so one pt is 116 / 30 px (exact at S = 30, within 0.2 pt across the
// 26 to 34 band, like the cream rim).  The medallion covers the disc itself, so
// only the 1 pt offset and the 3 pt falloff show; nothing extends past about
// 4 pt and there is no colour.
export const SHADOW_TEX_PX = 192;
function makeContactShadowTexture() {
  const pxPerPt = 116 / 30;
  const c = document.createElement('canvas');
  c.width = c.height = SHADOW_TEX_PX;
  const g = c.getContext('2d');
  g.shadowColor = 'rgba(0,0,0,.45)';
  // A canvas shadow needs a caster. Draw it far off canvas and throw its shadow
  // back by the same offset, so only the shadow lands on the texture.
  const throwX = 1000;
  g.shadowOffsetX = throwX;
  g.shadowOffsetY = 1 * pxPerPt;
  g.shadowBlur = 3 * pxPerPt;
  g.fillStyle = '#000';
  g.beginPath();
  g.arc(SHADOW_TEX_PX / 2 - throwX, SHADOW_TEX_PX / 2, 58, 0, Math.PI * 2);
  g.fill();
  return badgeTexture(c);
}

// Answer dot marks (plain reveal only): the app navy, and the dark ring's
// stroke in pt.  The ring opacity (0.85) is set per frame in Pin.update.
const ANSWER_NAVY = '#0B1220';
const ANSWER_DARK_RING_PT = 2;

// The buried-count badge: 11 pt white text on a dark pill.  The 43 px glyphs
// of this 96 px canvas are 11 pt when the sprite is BADGE_PT wide.
export const BADGE_PT = 96 * 11 / 43;
export function makeStackChipTexture(count = 'N') {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(3,10,22,.92)';
  g.beginPath();
  g.roundRect(5, 20, 86, 56, 28);
  g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 43px sans-serif';
  g.fillText(`+${count}`, 48, 51);
  return badgeTexture(c);
}

// Client (CSS px) point -> NDC, relative to the canvas's own box.
export function clientToNdc(clientX, clientY, out) {
  return out.set(((clientX - viewLeft) / state.viewW) * 2 - 1, -((clientY - viewTop) / state.viewH) * 2 + 1);
}

// Globe-local unit normal under a screen point, or null off the globe.
export function globeNormalAt(clientX, clientY) {
  const ndc = clientToNdc(clientX, clientY, new THREE.Vector2());
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  globe.updateMatrixWorld();
  const local = ray.ray.clone().applyMatrix4(globe.matrixWorld.clone().invert());
  const hit = local.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3());
  return hit ? hit.normalize() : null;
}

// Place (or move) the unconfirmed guess pin under a screen point.
export function placeGuessPin(clientX, clientY) {
  if (!window.__canGuess) return;
  const normal = globeNormalAt(clientX, clientY);
  if (!normal) return; // tapped space, not the globe
  if (state.activePin >= 0) pins[state.activePin].release();
  state.activePin = (state.activePin + 1) % pins.length;
  pins[state.activePin].drop(normal);
  if (navigator.vibrate) navigator.vibrate(8);
  state.pendingGuess = vec3ToLatLng(normal);
  host.showLockButton();
  host.setGuessHint(pointerFine() ? 'Click elsewhere to move it, or lock it in' : 'Tap elsewhere to move it, or lock it in');
}

// ---------------------------------------------------------------------------
// View state and interaction
// ---------------------------------------------------------------------------
// Desktop-globe model: orientation = RX(pitch) * RY(yaw). The polar axis in
// world space is RX(pitch) * (0,1,0), which does not depend on yaw, so the
// globe spins without limit about its own axis and that axis never precesses.
// pitch is the tilt toward the viewer (= latitude at screen centre), clamped
// so you can look down at the poles but north never flips past the top.
// Start centred on lat 20, lng 10, drifting in from a wider view.
export const _home = latLngToVec3(20, 10);
export const HOME_PITCH = 20 * DEG; // load-time tilt; the flyover pullback settles back to it

// nearest equivalent of angle a to reference b (keeps yaw continuous)
export const nearAngle = (a, b) => a + Math.round((b - a) / (2 * Math.PI)) * 2 * Math.PI;

// world-space point on the unit sphere under a screen point, or null
export const _ray = new THREE.Raycaster();
export const _unitSphere = new THREE.Sphere(new THREE.Vector3(), 1);
export function sphereHit(clientX, clientY, out) {
  _ray.setFromCamera(clientToNdc(clientX, clientY, new THREE.Vector2()), camera);
  return _ray.ray.intersectSphere(_unitSphere, out);
}

// Grab-and-solve drag: find the yaw/pitch that puts the grabbed surface point
// L (globe-local) exactly under the finger (world point D).
//   y-row of RX(-pitch) D must equal L.y   -> pitch (two roots, take nearest)
//   then RY(yaw) rotates L.xz onto M.xz      -> yaw
// Returns false when the point can't be held exactly (off the globe, limb),
// and null without touching the view when holding it needs a pitch past
// PITCH_LIMIT. Solving yaw at the clamped pitch there turned the overshoot
// into a whirl about the pole (a straight drag toward Antarctica spun the
// globe ~120 deg), so the caller falls back to screen deltas instead.
export const _D = new THREE.Vector3();
export function solveGrab(L, clientX, clientY) {
  if (!sphereHit(clientX, clientY, _D)) return false;
  const R = Math.hypot(_D.y, _D.z);
  const alpha = Math.atan2(_D.z, _D.y);
  const c = L.y / Math.max(R, 1e-6);
  const spread = Math.acos(clamp(c, -1, 1));
  const p1 = nearAngle(alpha + spread, state.pitch);
  const p2 = nearAngle(alpha - spread, state.pitch);
  const p = Math.abs(p1 - state.pitch) < Math.abs(p2 - state.pitch) ? p1 : p2;
  if (Math.abs(p) > PITCH_LIMIT) return null;
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const mx = _D.x;
  const mz = -_D.y * sp + _D.z * cp; // z-row of RX(-p) D
  state.pitch = p;
  state.yaw = nearAngle(Math.atan2(mx, mz) - Math.atan2(L.x, L.z), state.yaw);
  return Math.abs(c) <= 1;
}

export function computeFit() {
  const aspect = state.viewW / state.viewH;
  const vHalf = (FOV / 2) * DEG;
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  const half = Math.min(vHalf, hHalf);
  const fill = aspect < 1 ? 1.1 : 0.66; // globe radius as a fraction of the shorter half-extent; portrait shows the full disc like MapTap
  return 1 / Math.sin(Math.atan(fill * Math.tan(half)));
}

// Size from the canvas's laid-out CSS box, not window.innerWidth/innerHeight.
// On iOS (viewport-fit=cover, toolbars, standalone) innerHeight can differ from
// the fixed canvas's real height; the image then stretches to the CSS box while
// taps are mapped against innerHeight, so pins land below the finger.
export let viewLeft = 0;
export let viewTop = 0;
export function resize() {
  const r = canvas.getBoundingClientRect();
  viewLeft = r.left;
  viewTop = r.top;
  state.viewW = Math.max(1, r.width || window.innerWidth);
  state.viewH = Math.max(1, r.height || window.innerHeight);
  renderer.setSize(state.viewW, state.viewH, false);
  camera.aspect = state.viewW / state.viewH;
  camera.updateProjectionMatrix();
  const firstRun = state.fitDist === 3 && state.dist === 6;
  state.fitDist = computeFit();
  state.maxDist = state.fitDist * 1.55;
  if (firstRun) {
    state.targetDist = state.fitDist;
    state.dist = state.fitDist * 1.45;
  }
  state.targetDist = clamp(state.targetDist, MIN_DIST, state.maxDist);
  outlineMaterials.forEach((m) => m.resolution.set(state.viewW, state.viewH));
  if (host.answerLineMaterial) host.answerLineMaterial.resolution.set(state.viewW, state.viewH);
  if (host.answerLineCasingMaterial) host.answerLineCasingMaterial.resolution.set(state.viewW, state.viewH);
  if (host.countryOutline) host.countryOutline.mats.forEach((m) => m.resolution.set(state.viewW, state.viewH));
  if (host.regionOutline) host.regionOutline.mats.forEach((m) => m.resolution.set(state.viewW, state.viewH));
  if (host.extentOutline) host.extentOutline.mats.forEach((m) => m.resolution.set(state.viewW, state.viewH));
}

// Zoom scales altitude, not distance from the centre: map scale goes with
// altitude, so a pinch or wheel notch feels the same at any depth instead of
// slamming through the last few hundred km near MIN_DIST.
const zoomTo = (from, factor) => clamp(1 + (from - 1) * factor, MIN_DIST, state.maxDist);

let samples = []; // recent {t, yaw, pitch} while dragging, for release velocity
let tap = null;
export let pinch = null;
let grab = null; // globe-local point held under the finger centroid
let grabWorld = null; // the same point in world space, or null off the globe
let dragAt = null; // centroid already applied to the view
let interacted = false;
const _inv = new THREE.Quaternion();

function markInteraction() {
  state.lastInteraction = performance.now();
  if (!interacted) {
    interacted = true;
    hud.classList.add('dim');
  }
}

function centroid() {
  let x = 0;
  let y = 0;
  for (const p of pointers.values()) { x += p.x; y += p.y; }
  return { x: x / pointers.size, y: y / pointers.size };
}

function pinchSpan() {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Pick up the surface point under (x, y) in globe-local space. Points within
// ~5 deg of a pole can't steer yaw, so those drags fall back to screen deltas.
function grabAt(x, y) {
  dragAt = { x, y };
  const hit = sphereHit(x, y, new THREE.Vector3());
  grabWorld = hit && hit.clone();
  setGlobeQuaternion(globe, state.yaw, state.pitch);
  grab = hit && hit.applyQuaternion(_inv.copy(globe.quaternion).invert());
  if (grab && Math.hypot(grab.x, grab.z) < 0.09) grab = null;
}

// Screen-delta drag, used near a pole and past the pitch limit: horizontal
// motion spins the globe about its axis, vertical motion tilts it (and is
// simply absorbed at the limit). Yaw moves a surface point sideways at rate
// g = cos(pitch) z - sin(pitch) y (x of axis x point), which flips sign past a
// visible pole, so a finger below the south pole still drags the ground with
// it. Dividing by g tracks the finger; near g = 0 (level with the pole) the
// gain eases through zero instead, so a swipe across the pole can't whip or
// jitter the yaw between directions.
function screenDrag(c) {
  const k = radPerPx();
  const g = grabWorld ? Math.cos(state.pitch) * grabWorld.z - Math.sin(state.pitch) * grabWorld.y : 1;
  state.yaw += ((c.x - dragAt.x) * k * g) / Math.max(g * g, 0.35 * 0.35);
  state.pitch = clamp(state.pitch + (c.y - dragAt.y) * k, -PITCH_LIMIT, PITCH_LIMIT);
  grabAt(c.x, c.y);
}

function resetAnchor() {
  const c = centroid();
  grabAt(c.x, c.y);
  samples = [{ t: performance.now(), yaw: state.yaw, pitch: state.pitch }];
  pinch = pointers.size >= 2 ? { span: pinchSpan(), dist: state.targetDist } : null;
}

// Move the view so the grabbed point follows the finger centroid. Runs on
// pointer moves and every frame (a pinch zoom shifts the mapping between moves).
export function applyDrag() {
  if (viewInputLocked()) return;
  const c = centroid();
  // At the limit the exact solve can still hold a point by whirling yaw about
  // the nearby pole, so stay on screen deltas until the drag tilts back off it.
  if (grab && Math.abs(state.pitch) < PITCH_LIMIT) {
    const held = solveGrab(grab, c.x, c.y);
    if (held === null) screenDrag(c); // past the pitch limit
    else if (!held) grabAt(c.x, c.y); // hit a limit: re-grab so reversing responds at once
  } else if (dragAt) {
    screenDrag(c);
  }
  dragAt = c;
}

// Drop every tracked pointer and gesture. iOS can lose a touch without ever
// delivering its pointerup; this clears such phantoms when the page blurs or hides.
function resetInput() {
  gestureEnd('pinch', { dist: state.dist, targetDist: state.targetDist, reason: 'reset' });
  pointers.clear();
  pinch = tap = null;
  samples = [];
  grab = grabWorld = dragAt = null;
  canvas.classList.remove('dragging');
}

export function lockViewInput() {
  resetInput();
  state.vYaw = state.vPitch = state.autoSpin = 0;
  state.revealView = null;
  state.targetDist = state.dist;
}

function recordSample() {
  const now = performance.now();
  samples.push({ t: now, yaw: state.yaw, pitch: state.pitch });
  while (samples.length > 2 && now - samples[0].t > 90) samples.shift();
}

// Pins, the starting view, and every input listener, in their original order.
export function initPin(main) {
  host = main;
  guessBadgeTex = makeOwnBadgeTexture();
  capGeometry = new THREE.SphereGeometry(1.0025, 72, 18, 0, Math.PI * 2, 0, 0.25);
  stemGeometry = new THREE.CylinderGeometry(0.0026, 0.0026, 1, 8, 1, true).translate(0, 0.5, 0);
  const localBadgeKind = ownBadgeKind();
  pins = [new Pin({ color: drawInkColor(), badge: guessBadgeTex, own: true, badgeKind: localBadgeKind }), new Pin({ color: drawInkColor(), badge: guessBadgeTex, own: true, badgeKind: localBadgeKind })];
  pins.forEach((p) => globe.add(p.root));
  correctPin = new Pin({ color: ANSWER_COLOR, badge: null, answer: true });
  globe.add(correctPin.root);
  state.yaw = Math.atan2(-_home.x, _home.z); // yaw facing lng 10
  state.pitch = HOME_PITCH;
  window.addEventListener('resize', resize);
  // The canvas box can change without a window resize (iOS toolbar, rotation settle).
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  resize();
  canvas.addEventListener('pointerdown', (e) => {
    if (viewInputLocked()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.delete(e.pointerId); // a stale entry under a reused id
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) traceMark('input-start', { kind: 'pointer' });
    if (pointers.size === 2) gestureStart('pinch', { dist: state.dist, targetDist: state.targetDist });
    state.revealView = null; // the reveal starts framed, but remains freely explorable
    state.vYaw = state.vPitch = 0; // grab stops the spin, and the idle drift with it
    state.autoSpin = 0;
    tap = pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    resetAnchor();
    if (pointers.size === 2) prioritizeInsetZoom();
    pauseDailyPrefetch();
    canvas.classList.add('dragging');
    markInteraction();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (viewInputLocked()) return;
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;

    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_MAX_MOVE) tap = null;

    if (pinch && pointers.size >= 2) {
      const span = Math.max(pinchSpan(), 1);
      const want = 1 + (pinch.dist - 1) * (pinch.span / span);
      const before = state.targetDist;
      state.targetDist = clamp(want, MIN_DIST, state.maxDist);
      if (state.targetDist !== before) prioritizeInsetZoom();
      // Past a limit, re-base so reversing the pinch responds immediately.
      if (state.targetDist !== want) pinch = { span, dist: state.targetDist };
    }

    applyDrag();
    recordSample();
    markInteraction();
  });

  function endPointer(e) {
    if (viewInputLocked()) return;
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) gestureEnd('pinch', { dist: state.dist, targetDist: state.targetDist });
    const now = performance.now();

    if (pointers.size === 0) {
      traceMark('input-end', { kind: 'pointer' });
      canvas.classList.remove('dragging');
      if (tap && e.type === 'pointerup' && state.gameMode === 'guess' && now - tap.t < GUESS_TAP_MAX_MS) {
        if (!host.nearLockButton(e.clientX, e.clientY) && !host.nearTopUI(e.clientX, e.clientY)) placeGuessPin(e.clientX, e.clientY);
      } else if (tap && e.type === 'pointerup' && now - tap.t < TAP_MAX_MS) {
        if (state.gameMode === 'review') host.pickReviewRound(e.clientX, e.clientY);
      } else if (samples.length >= 2) {
        // fling: carry the view's own angular velocity over the last ~90 ms
        const last = samples[samples.length - 1];
        const first = samples[0];
        const dt = (last.t - first.t) / 1000;
        if (now - last.t < 60 && dt > 0.008) {
          state.vYaw = clamp((last.yaw - first.yaw) / dt, -MAX_SPIN, MAX_SPIN);
          state.vPitch = clamp((last.pitch - first.pitch) / dt, -MAX_SPIN, MAX_SPIN);
        }
      }
      tap = null;
      samples = [];
      pinch = null;
      grab = dragAt = null;
    } else {
      tap = null;
      resetAnchor(); // re-anchor on the remaining finger so nothing jumps
    }
    markInteraction();
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  // Losing capture without a pointerup ends the pointer; the tap paths need e.type 'pointerup'.
  canvas.addEventListener('lostpointercapture', endPointer);
  window.addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (viewInputLocked()) return;
      e.preventDefault();
      traceMark('input-wheel', { deltaY: e.deltaY });
      gestureStart('wheel', { dist: state.dist, targetDist: state.targetDist, deltaY: e.deltaY }); // ends in recordFrame after 150 ms idle
      const unit = e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.012 : 0.0015;
      state.targetDist = zoomTo(state.targetDist, Math.exp(e.deltaY * unit));
      prioritizeInsetZoom();
      pauseDailyPrefetch();
      markInteraction();
    },
    { passive: false }
  );
  // iOS Safari page-zoom gestures
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((t) =>
    document.addEventListener(t, (e) => e.preventDefault(), { passive: false })
  );
}
