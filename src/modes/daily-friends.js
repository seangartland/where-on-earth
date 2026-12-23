// ---------------------------------------------------------------------------
// Friends on the Daily: friends' pins on the reveal and the review recap.
// Loaded only by a signed-in accounts build (dynamic imports in round.js and
// daily-game.js), so a signed-out or accounts=0 Daily never runs any of it.
// Data comes from src/account/friends.js (the POST's daily-friend-pins event,
// its memory cache, and the review GET); every distance and score shown for
// a friend is recomputed in src/game/friend-rows.js. Nothing here waits on
// the worker: a slow, failed or offline response simply shows nothing.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TAP_MAX_MS, TAP_MAX_MOVE, FRIEND_MIN_DIST } from '../core/config.js';
import { clamp } from '../core/math.js';
import { state } from '../core/state.js';
import { latLngToVec3, canvas, globe } from '../globe/scene.js';
import { Pin, makeBadgeTexture, makeStackChipTexture, hasVisiblePinCluster, visibleFriendStackGroups, screenSealPixels, badgeDrawnFraction } from '../globe/pin.js';
import { friendStackFanOffsets, friendStackState } from '../globe/friend-stack.js';
import { BADGE_KIND } from '../globe/badge-style.js';
import { frameAnswerCenteredRevealPoints, setSheetExpanded, whenRevealBeat } from '../globe/reveal.js';
import { beatTiming } from '../globe/reveal-beats.js';
import { gameEls } from '../core/dom.js';
import { friendRows, chipText, popoverText, stripChips, sameGuess } from '../game/friend-rows.js';
import { backfillToday, cachedFriendPins, fetchFriendPins, flushPendingQueue, listFriends } from '../account/friends.js';
import { SEAL_DISCS } from '../account/avatar.js';
import { friendDrawInkColor } from '../game/draw-ink.js';
import { contrastTextColor } from '../account/seal-palette.js';
import { reviewEls, reviewFacing, screenOf, setFriendLayer } from '../game/review-shared.js';

// Warm off-white: neither the guess orange nor ANSWER_COLOR. The exact shade
// is a visual-review call.
const FRIEND_COLOR = new THREE.Color('#f3e7d3');
const FRIEND_CORE = '#fffaf0';
const FRIEND_BRIGHT = new THREE.Color('#ffffff');
// Pin owns the role ratio (friend .8S); do not replace its screen-sized badge
// with a world-sized medallion here, especially in recap clusters.
const FRIEND_PIN_SCALE = 1;
const MEDALLION = 0.12; // a friend's initial medallion diameter, in pin tip units
const MEDALLION_X = -0.075; // hung off the halo's edge, clear of the guess point
// Spots the medallion may hang on, as tip-local [x, z], in order of
// preference: the usual side first, then the other seven compass points
// around the halo, then the same eight a little farther out. All but the
// first are used only when the player's distance label would cover it.
const MEDALLION_SIDES = [1, 1.6].flatMap((reach) => [0, 4, 2, 6, 1, 7, 3, 5].map((k) => {
  const a = (k * Math.PI) / 4;
  return [MEDALLION_X * reach * Math.cos(a), MEDALLION_X * reach * Math.sin(a)];
}));
const LABEL_PAD = 4; // css px kept between a medallion and the distance label
const SLOW_MS = 4000; // a reveal response later than this is dropped
const GLOW_MS = 1200;
const POP_MS = 2600;
const PIN_HIT = 30; // css px

let view = null; // the round whose friends are on screen (reveal or recap)
let popTimer = 0;
const pinPool = [];
const badges = new Map();
let firstPin = null; // the stored guess from another device (GUESS_LOCKED)
const _up = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();

// Friend count and the player's own sharing switch: they decide between no
// strip and "No friends have played this one yet".
let friendsInfo = null;
function loadFriendsInfo(refresh = false) {
  if (!friendsInfo || refresh) {
    friendsInfo = listFriends()
      .then((r) => (r ? { count: r.friends?.length || 0, sharePins: r.me?.sharePins !== false } : null))
      .catch(() => null);
  }
  return friendsInfo;
}

function badgeFor(kind, text, discColor) {
  const key = `${kind}:${text}:${discColor || ''}`;
  if (!badges.has(key)) badges.set(key, makeBadgeTexture(kind, 0, text, discColor));
  return badges.get(key);
}

function friendPin(i) {
  if (!pinPool[i]) {
    const pin = new Pin({ color: FRIEND_COLOR, badge: badgeFor('friend', '?'), badgeKind: BADGE_KIND.MEDALLION });
    pin.capMat.uniforms.uPulse.value = 0; // no pulse: the pulse is yours
    pin.isFriend = true;
    globe.add(pin.root);
    pinPool[i] = pin;
  }
  return pinPool[i];
}

function setGlow(pin, on) {
  pin.glowUntil = on ? performance.now() + GLOW_MS : 0;
  pin.setColor(on ? FRIEND_BRIGHT : FRIEND_COLOR, on ? '#ffffff' : FRIEND_CORE);
  if (pin.seal) pin.badge.material.color.set('#ffffff');
}

function releasePins(from = 0) {
  for (let i = from; i < pinPool.length; i++) pinPool[i].release();
}

// The cached response for the view's location, if one has landed.
function adopt(v) {
  const location = cachedFriendPins(v.date)?.locations?.[v.locationId];
  if (!location) return false;
  v.data = { friends: location.friends || [] };
  v.stored = location.mine || null;
  return true;
}

export function clearFriends() {
  clearTimeout(popTimer);
  if (view) {
    view.strip?.remove();
    view.board?.remove();
  }
  view = null;
  releasePins();
  pinPool.forEach((pin) => clearStackPin(pin));
  firstPin?.release();
}

// Two triggers, kept apart. The medallions drop and fade in on the friends
// beat (v.beat, from the reveal beat clock). The camera reframing and the
// strip wait for the postcard hand-off and the sheet (v.settled). The camera
// used to run inside the drop, so moving the drop earlier would have moved it.
function render(v) {
  if (v !== view || !v.beat || !v.data) return;
  const rows = friendRows(v.data.friends, v.answer);
  const key = JSON.stringify([rows.map((r) => [r.friendId, r.guess.lat, r.guess.lng]), v.stored]);
  if (key === v.key) return;
  v.key = key;
  v.rows = rows;
  v.expanded = false;
  v.friendStacks = [];
  const fade = beatTiming('friends');
  rows.forEach((row, i) => {
    const pin = friendPin(i);
    const discColor = SEAL_DISCS[row.seal?.disc];
    pin.seal = Boolean(discColor);
    pin.badge.material.map = badgeFor('friend', row.seal?.initials || row.initial, discColor);
    setGlow(pin, false);
    pin.drop(latLngToVec3(row.guess.lat, row.guess.lng));
    // The recap keeps its quick appear; the reveal fades on the friends beat.
    const beatFade = v.mode === 'reveal';
    pin.appearDur = beatFade ? fade.dur / 1000 : 0.14;
    pin.t = beatFade && !fade.dur ? 0 : -i * 0.08; // a light stagger, nearest first
    clearStackPin(pin);
  });
  releasePins(rows.length);
  if (rows.length) {
    // Roots are visible as soon as they drop, so this uses the real projected
    // collision graph rather than friend-coordinate proximity.
    configureFriendStacks(v);
  }
  if (v.settled) settleFriends(v);
}

// Everything that waits for the settle trigger: the strip, the nudge line and
// the camera step. Runs on settle, and again after a later drop.
function settleFriends(v) {
  if (v !== view || !v.settled || !v.key) return;
  if (v.rows?.length) {
    mountStrip(v);
    frameFriends(v);
    return;
  }
  // Nobody's pin for this place: a muted line if you have friends (and see
  // their pins), otherwise no strip at all.
  const key = v.key;
  v.strip?.remove();
  v.strip = null;
  v.board?.remove();
  v.board = null;
  firstPin?.release();
  loadFriendsInfo().then((info) => {
    if (v !== view || v.key !== key) return;
    if (info?.count === 0 && nudgeDismissals('woe-nudge-review-dismissed') < 2) mountStrip(v, true);
    else if (info?.count && info.sharePins) mountStrip(v);
  });
}

// The camera step, on the settle trigger: once the postcard is out and the
// sheet is up, with the medallions already on the globe. Once per drop.
function frameFriends(v) {
  if (v !== view || v.mode !== 'reveal' || !v.settled || !v.rows?.length || v.framedKey === v.key) return;
  v.framedKey = v.key;
  // A close guess frames tight on the two pins; with friends on the globe,
  // hold the minimum range so their pins stay in view too.
  if (state.targetDist < FRIEND_MIN_DIST) state.targetDist = FRIEND_MIN_DIST;
  // If the pins make the design-defined close-disc cluster, re-run the real
  // answer-centred framing path with every member. The answer remains the
  // fixed target; this merely backs/pans the camera enough to keep each full
  // marker in its safe box.
  if (hasVisiblePinCluster()) {
    // The solver takes globe-local unit vectors; v.answer and v.localGuess are
    // {lat, lng}. Passing them raw gave NaN yaw/pitch and dist 14 (the giant
    // atmosphere disc, no globe or pins).
    frameAnswerCenteredRevealPoints(
      latLngToVec3(v.answer.lat, v.answer.lng),
      [v.localGuess, ...v.rows.map((row) => row.guess)].map((guess) => latLngToVec3(guess.lat, guess.lng)),
    );
  }
}

function clearStackPin(pin) {
  pin.badge.visible = true; // an in-fan chip carrier hides its disc
  pin.stackMode = null;
  pin.stackChipCount = 0;
  pin.stackOffset.set(0, 0);
}

function configureFriendStacks(v) {
  const indexOf = new Map(pinPool.map((pin, index) => [pin, index]));
  v.friendStacks = visibleFriendStackGroups().map((pins) => ({
    pins: pins.sort((a, b) => indexOf.get(a) - indexOf.get(b)),
    expanded: false,
  }));
  syncFriendStacks(v);
}

// Keep the two-disc stack or expanded radial fan in screen space.  The fan is
// clamped to the viewport, including a 390px phone, before the offset reaches
// Pin's existing screen-to-world placement conversion.
function syncFriendStacks(v) {
  for (const stack of v.friendStacks || []) {
    const stackState = friendStackState(stack.pins, stack.expanded);
    // `getWorldPosition()` includes last frame's stackOffset. Remove that
    // screen-space nudge so every fan frame starts at each disc's true centre.
    const centres = stack.pins.map((pin) => {
      const [x, y] = screenOf(pin.badge.getWorldPosition(_w).clone());
      return { x: x - pin.stackOffset.x, y: y - pin.stackOffset.y };
    });
    const anchor = centres.reduce((sum, centre) => ({ x: sum.x + centre.x, y: sum.y + centre.y }), { x: 0, y: 0 });
    anchor.x /= centres.length; anchor.y /= centres.length;
    const size = 0.8 * screenSealPixels(state.dist, state.maxDist);
    const fanOffsets = stack.expanded ? friendStackFanOffsets(centres, size, state.viewW, state.viewH, fanAnswerPosition(v)) : null;
    // Past six friends the first folded pin carries the fan's "+N" chip in the
    // sixth ring slot.  Pin draws that chip only in its 'stack' mode, at the
    // badge's upper-right corner, so the carrier's own disc is hidden and the
    // offset below aims the chip's centre, not the badge's, at the slot.
    const chipCarrier = stack.expanded && stackState.folded.length ? stackState.folded[0] : null;
    stack.pins.forEach((pin, index) => {
      const { x, y } = centres[index];
      if (pin === chipCarrier) {
        pin.badge.visible = false;
        const badgePx = size / badgeDrawnFraction(pin.badgeKind);
        pin.stackMode = 'stack';
        pin.stackChipCount = stackState.chipCount;
        pin.stackOffset.set(fanOffsets[index].x - badgePx * 0.34, fanOffsets[index].y + badgePx * 0.27);
        pin.stackChip.material.map = makeStackChipTexture(pin.stackChipCount);
        pin.stackChip.material.needsUpdate = true;
        return;
      }
      if (stackState.folded.includes(pin)) {
        pin.badge.visible = true; // a former chip carrier gets its disc back
        pin.stackMode = 'folded';
        pin.stackChipCount = 0;
        pin.stackOffset.set(0, 0);
        return;
      }
      pin.stackMode = stack.expanded ? 'fan' : 'stack';
      if (stack.expanded) pin.stackOffset.set(fanOffsets[index].x, fanOffsets[index].y);
      else {
        const angle = index === 0 ? -Math.PI * 0.75 : Math.PI * 0.25;
        const radius = size * 0.18;
        const wantX = Math.min(state.viewW - size / 2, Math.max(size / 2, anchor.x + Math.cos(angle) * radius));
        const wantY = Math.min(state.viewH - size / 2, Math.max(size / 2, anchor.y + Math.sin(angle) * radius));
        pin.stackOffset.set(wantX - x, wantY - y);
      }
      pin.stackChipCount = !stack.expanded && index === 0 ? stackState.chipCount : 0;
      if (pin.stackChipCount) {
        pin.stackChip.material.map = makeStackChipTexture(pin.stackChipCount);
        pin.stackChip.material.needsUpdate = true;
      }
    });
  }
}

// The answer's screen position, where its glow sits (the top of the pin's
// stem), or null when the view has no answer.  The answer never moves, so the
// fan can steer away from it.
const ANSWER_GLOW_HEIGHT = 1.072; // 1 + the pin's rest height (pin.js REST_H)
function fanAnswerPosition(v) {
  if (!Number.isFinite(v.answer?.lat) || !Number.isFinite(v.answer?.lng)) return null;
  _a.copy(latLngToVec3(v.answer.lat, v.answer.lng)).multiplyScalar(ANSWER_GLOW_HEIGHT).applyQuaternion(globe.quaternion);
  const [x, y] = screenOf(_a);
  return { x, y };
}

function foldExpandedStacks(v) {
  let changed = false;
  for (const stack of v.friendStacks || []) {
    if (stack.expanded) { stack.expanded = false; changed = true; }
  }
  if (changed) syncFriendStacks(v);
  return changed;
}

function mountStrip(v, showNudge = false) {
  const strip = v.strip || document.createElement('div');
  strip.className = 'friends-strip';
  strip.setAttribute('aria-label', "Friends' pins");
  strip.replaceChildren();
  // GUESS_LOCKED from another device: friends saw the stored guess, so it is
  // drawn and labelled; the local pin and result stay as they are.
  const otherDevice = v.mode === 'reveal' && v.stored && !sameGuess(v.stored, v.localGuess);
  if (otherDevice) {
    strip.append(Object.assign(document.createElement('p'), { className: 'friends-note', textContent: 'Your first guess (other device)' }));
    if (!firstPin) {
      firstPin = new Pin({ badge: badgeFor('guess', '1ST') });
      firstPin.capMat.uniforms.uPulse.value = 0;
      globe.add(firstPin.root);
    }
    firstPin.drop(latLngToVec3(v.stored.lat, v.stored.lng));
  } else firstPin?.release();
  if (showNudge) {
    const nudge = document.createElement('aside');
    nudge.className = 'friend-nudge';
    const addFriend = Object.assign(document.createElement('button'), { type: 'button', className: 'text-button', textContent: 'Add a friend' });
    addFriend.addEventListener('click', async () => {
      const { openFriendsHome } = await import('../social/friends-page.js');
      await openFriendsHome();
    });
    const dismiss = Object.assign(document.createElement('button'), { type: 'button', className: 'friend-nudge-dismiss', textContent: '×' });
    dismiss.setAttribute('aria-label', 'Dismiss friend reminder');
    dismiss.addEventListener('click', () => {
      saveNudgeDismissal('woe-nudge-review-dismissed');
      strip.remove();
      if (v.strip === strip) v.strip = null;
    });
    // The action opens the sentence so text, action and dismiss share one line.
    nudge.append(addFriend, Object.assign(document.createElement('span'), { textContent: ' to see their pins next to yours.' }), dismiss);
    strip.append(nudge);
  } else if (v.rows.length) {
    v.chips = Object.assign(document.createElement('div'), { className: 'friends-chips' });
    strip.append(v.chips);
    renderChips(v);
  } else {
    strip.append(Object.assign(document.createElement('p'), { className: 'friends-empty', textContent: 'No friends have played this one yet' }));
  }
  v.pop = Object.assign(document.createElement('p'), { className: 'friend-pop', hidden: true });
  v.pop.setAttribute('role', 'status');
  strip.append(v.pop);
  if (!strip.isConnected) {
    if (v.mode === 'reveal') gameEls.peekBar.after(strip);
    else reviewEls.card.querySelector('.recap-band').after(strip);
  }
  v.strip = strip;
  if (v.mode === 'reveal') renderBoard(v);
}

// The reveal sheet's flyup carries the round's ranked friend board under the
// fact: your row plus each friend's, nearest first. The collapsed card keeps
// the compact chips; the board is the expanded detail (Sean, 2026-11-09).
function renderBoard(v) {
  v.board?.remove();
  v.board = null;
  if (!v.rows?.length) return;
  const mine = v.localGuess ? friendRows([{ friendId: 'you', displayName: 'You', guess: v.localGuess }], v.answer)[0] : null;
  const ranked = [...(mine ? [mine] : []), ...v.rows].sort((a, b) => a.kmExact - b.kmExact);
  const board = Object.assign(document.createElement('div'), { className: 'friends-board' });
  board.append(Object.assign(document.createElement('p'), { className: 'friends-board-title', textContent: 'Friends this round' }));
  for (const row of ranked) {
    const el = Object.assign(document.createElement('div'), { className: `friend-board-row${row.friendId === 'you' ? ' you' : ''}` });
    const av = Object.assign(document.createElement('span'), { className: 'ft-av', textContent: row.initial || row.name.charAt(0) });
    const name = Object.assign(document.createElement('span'), { className: 'ft-name', textContent: row.name });
    const km = Object.assign(document.createElement('span'), { className: 'ft-km', textContent: row.distance });
    const score = Object.assign(document.createElement('span'), { className: 'ft-score', textContent: `+${row.score}` });
    el.append(av, name, km, score);
    board.append(el);
  }
  gameEls.fact.after(board);
  v.board = board;
}

function nudgeDismissals(key) {
  try { return Math.max(0, Number.parseInt(localStorage.getItem(key), 10) || 0); } catch { return 0; }
}

function saveNudgeDismissal(key) {
  try { localStorage.setItem(key, String(nudgeDismissals(key) + 1)); } catch { /* unavailable */ }
}

function renderChips(v) {
  const { chips, more } = stripChips(v.rows, v.expanded);
  v.chips.replaceChildren(...chips.map((row, i) => {
    const chip = Object.assign(document.createElement('button'), { type: 'button', className: 'review-pill friend-chip' });
    // One colour per player here too: the chip's seal disc is the friend's
    // seal colour, the same ink their Sketch line uses.
    const ink = friendDrawInkColor(row);
    if (ink) {
      chip.classList.add('has-seal');
      chip.style.setProperty('--ink', ink);
      chip.style.setProperty('--seal-text', contrastTextColor(ink, '#f6edd8', '#13254a'));
    }
    chip.append(Object.assign(document.createElement('span'), { className: 'friend-chip-seal', textContent: row.initial || '?' }), Object.assign(document.createElement('b'), { textContent: row.name }), ` ${row.distance}`);
    chip.setAttribute('aria-label', chipText(row));
    chip.addEventListener('click', () => showPopover(v, i));
    return chip;
  }));
  if (more) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'review-pill friend-chip', textContent: `+${more}` });
    button.setAttribute('aria-label', `Show all ${v.rows.length} friends`);
    button.addEventListener('click', () => {
      v.expanded = true;
      renderChips(v);
    });
    v.chips.append(button);
  }
}

function showPopover(v, i) {
  if (v !== view || !v.pop) return;
  v.pop.textContent = popoverText(v.rows[i]);
  v.pop.hidden = false;
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { if (v.pop) v.pop.hidden = true; }, POP_MS);
  setGlow(pinPool[i], true);
}

// True when `pin` is the in-fan "+N" chip carrier of an expanded stack.  A
// collapsed stack's chip carrier does not qualify: it still expands on tap.
function fanChipCarrier(v, pin) {
  const stack = (v.friendStacks || []).find((candidate) => candidate.pins.includes(pin));
  return !!stack?.expanded && pin.stackMode === 'stack' && pin.stackChipCount > 0;
}

function openFullFriendsList(v) {
  // Flyup route: the reveal sheet's "Friends this round" board ranks everyone.
  if (v.mode === 'reveal') {
    setSheetExpanded(true);
    v.board?.scrollIntoView?.({ block: 'nearest' });
  }
  // Strip route: show every friend chip (the recap's only list).
  if (v.chips && !v.expanded) { v.expanded = true; renderChips(v); }
  if (v.mode !== 'reveal') v.strip?.scrollIntoView?.({ block: 'nearest' });
}

// Nearest front-facing friend pin under a tap; true if one was hit.
function pickFriend(x, y) {
  const v = view;
  if (!v?.settled || !v.rows?.length) return false;
  let best = -1;
  let bestD = PIN_HIT;
  v.rows.forEach((row, i) => {
    const pin = pinPool[i];
    if (!pin.root.visible || reviewFacing(latLngToVec3(row.guess.lat, row.guess.lng)) <= 0) return;
    // An expanded fan's chip carrier hides its disc; the visible "+N" chip is
    // the target there, so it is tested at the chip itself.
    const parts = fanChipCarrier(v, pin) ? [pin.core, pin.badge, pin.stackChip] : [pin.core, pin.badge];
    for (const part of parts) {
      const [sx, sy] = screenOf(part.getWorldPosition(_w));
      const d = Math.hypot(sx - x, sy - y);
      if (d < bestD) { best = i; bestD = d; }
    }
  });
  if (best < 0) return foldExpandedStacks(v);
  const stack = (v.friendStacks || []).find((candidate) => candidate.pins.includes(pinPool[best]));
  if (stack) {
    // The "+N" chip of an open fan opens the full friends list: fold the fan,
    // then open the reveal sheet's ranked board (flyup) or the strip's full row.
    if (fanChipCarrier(v, pinPool[best])) {
      foldExpandedStacks(v);
      openFullFriendsList(v);
      return true;
    }
    // A collapsed stack opens from either visible disc; a hit inside its fan
    // closes it again.  Tapping elsewhere follows the same dismiss path.
    stack.expanded = !stack.expanded;
    syncFriendStacks(v);
    return true;
  }
  showPopover(v, best);
  return true;
}

// The player's guess-to-answer distance label in canvas px, or null when hidden.
function distanceLabelBox() {
  const el = gameEls.lineDistance;
  if (el.hidden) return null;
  const r = el.getBoundingClientRect();
  const c = canvas.getBoundingClientRect();
  return { l: r.left - c.left, t: r.top - c.top, r: r.right - c.left, b: r.bottom - c.top };
}

// Hang the medallion on the first side whose disc clears the label; if none
// does, on the side farthest from the label's centre.
function placeMedallion(pin, label) {
  const at = MEDALLION_SIDES.map(([x, z]) => {
    pin.badge.position.x = x;
    pin.badge.position.z = z;
    return screenOf(pin.badge.getWorldPosition(_w));
  });
  const [cx, cy] = screenOf(pin.core.getWorldPosition(_w));
  // disc radius in px, from the least foreshortened near-side offset
  const radius = Math.max(...at.slice(0, 8).map(([x, y]) => Math.hypot(x - cx, y - cy))) * (MEDALLION / 2 / -MEDALLION_X) + LABEL_PAD;
  const gap = ([x, y]) => Math.hypot(Math.max(label.l - x, 0, x - label.r), Math.max(label.t - y, 0, y - label.b));
  let side = at.findIndex((p) => gap(p) >= radius);
  if (side < 0) {
    const mx = (label.l + label.r) / 2, my = (label.t + label.b) / 2;
    const far = at.map(([x, y]) => Math.hypot(x - mx, y - my));
    side = far.indexOf(Math.max(...far));
  }
  [pin.badge.position.x, pin.badge.position.z] = MEDALLION_SIDES[side];
}

// Called every frame from updateReview, with the main pin scale.
function updateFriends(dt, scale) {
  const now = performance.now();
  const label = distanceLabelBox();
  if (view?.friendStacks?.length) syncFriendStacks(view);
  for (const pin of [...pinPool, firstPin]) {
    if (!pin || pin.state === 'idle') continue;
    if (pin.glowUntil && now > pin.glowUntil) setGlow(pin, false);
    pin.update(dt, state.elapsed, scale * FRIEND_PIN_SCALE * (pin.glowUntil ? 1.25 : 1));
    if (pin.state === 'idle') continue;
    // The medallion is the friend pin, centred on its point. Collision
    // resolution in Pin supplies any required displacement and leader.
    // badge sprites ignore depth, so fade them out as their pin rounds the limb
    _up.set(0, 1, 0).applyQuaternion(pin.root.quaternion);
    pin.badge.material.opacity *= clamp((reviewFacing(_up) + 0.02) / 0.12, 0, 1);
  }
}

// ---------------------------------------------------------------------------
// The reveal: called from revealGuess for every Daily round. settle() is run
// from the earn toast's whenPostcardDone hook. The medallions fade in on the
// friends beat of the reveal beat clock (a restored round has no beat to wait
// for); settle (postcard out, sheet up) runs the camera step and the strip.
// ---------------------------------------------------------------------------
export function beginFriendReveal({ date, slot, answer, guess, restoring }) {
  clearFriends();
  const v = { mode: 'reveal', date, slot, locationId: state.daily.ids[slot], answer, localGuess: guess, startedAt: performance.now(), data: null, beat: Boolean(restoring), settled: false };
  view = v;
  if (!restoring) {
    whenRevealBeat('friends', () => {
      if (v !== view) return;
      v.beat = true;
      render(v);
    });
  }
  loadFriendsInfo();
  if (!adopt(v) && restoring) {
    fetchFriendPins(date).then(() => {
      if (performance.now() - v.startedAt <= SLOW_MS && adopt(v)) render(v);
    }).catch(() => {});
  }
  return { settle: () => settleReveal(v) };
}

function settleReveal(v) {
  const ready = () => {
    if (v !== view || state.gameMode !== 'reveal') return;
    if (gameEls.reveal.hidden) {
      requestAnimationFrame(ready);
      return;
    }
    v.settled = true;
    // Safety net: if no beat clock ever ran, the sheet being up releases them.
    if (!v.beat) v.beat = true;
    const before = v.key;
    render(v);
    if (v.key === before) settleFriends(v); // already dropped on the beat
  };
  ready();
}

window.addEventListener('daily-friend-pins', (event) => {
  const v = view;
  const d = event.detail || {};
  if (!v || v.mode !== 'reveal' || d.date !== v.date || d.locationId !== v.locationId) return;
  if (performance.now() - v.startedAt > SLOW_MS) return;
  v.data = { friends: d.friends || [] };
  v.stored = d.stored?.guess || d.mine || null;
  render(v);
});

// Friend pins on the reveal take taps too (the review's go through pickReviewRound).
let tapAt = null;
canvas.addEventListener('pointerdown', (e) => { tapAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (e) => {
  const tap = tapAt;
  tapAt = null;
  if (!tap || state.gameMode !== 'reveal' || performance.now() - tap.t > TAP_MAX_MS) return;
  if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_MAX_MOVE) return;
  pickFriend(e.clientX, e.clientY);
});

// ---------------------------------------------------------------------------
// The review: one backfill and one GET when it opens; a round's friends show
// only while its recap is open.
// ---------------------------------------------------------------------------
export function enterFriendReview(date, openSlot = -1) {
  loadFriendsInfo(true);
  Promise.all([backfillToday(), flushPendingQueue()])
    .catch(() => {})
    .then(() => fetchFriendPins(date))
    .then(() => {
      if (view?.mode === 'recap' && view.date === date && adopt(view)) render(view);
    })
    .catch(() => {});
  if (openSlot >= 0) showFriendRecap(openSlot, date);
}

export function showFriendRecap(slot, date = state.daily.date) {
  clearFriends();
  const v = { mode: 'recap', date, slot, locationId: state.daily.ids[slot], answer: state.selected[slot], data: null, beat: true, settled: true };
  view = v;
  if (adopt(v)) render(v);
}

setFriendLayer({ update: updateFriends, clear: clearFriends, pick: pickFriend, recap: showFriendRecap });
