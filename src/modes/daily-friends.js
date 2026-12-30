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
import { Pin, makeBadgeTexture, tapSealCluster, raiseFriendSeal, clearFriendFocus } from '../globe/pin.js';
import { BADGE_KIND } from '../globe/badge-style.js';
import { frameAnswerCenteredRevealPoints, frameRevealOnPoint, whenRevealBeat, revealStrip, safeStrip } from '../globe/reveal.js';
import { planFriendFlight } from '../globe/reveal-framing.js';
import { beatTiming } from '../globe/reveal-beats.js';
import { gameEls } from '../core/dom.js';
import { friendRows, chipText, popoverText, stripChips, sameGuess } from '../game/friend-rows.js';
import { backfillToday, cachedFriendPins, fetchFriendPins, flushPendingQueue, listFriends } from '../account/friends.js';
import { SEAL_DISCS } from '../account/avatar.js';
import { friendDrawInkColor } from '../game/draw-ink.js';
import { contrastTextColor } from '../account/seal-palette.js';
import { reviewEls, reviewFacing, reviewDay, screenOf, setFriendLayer } from '../game/review-shared.js';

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

function badgeFor(kind, text, discColor, dim = false) {
  const key = `${kind}:${text}:${discColor || ''}${dim ? ':dim' : ''}`;
  if (!badges.has(key)) badges.set(key, makeBadgeTexture(kind, 0, text, discColor, dim));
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
  clearFriendFocus();
  releasePins();
  pinPool.forEach((pin) => { pin.sealName = ''; pin.friendBullseye = false; });
  firstPin?.release();
}

// Two triggers, kept apart. The medallions drop and fade in on the friends
// beat (v.beat, from the reveal beat clock). The camera reframing and the
// strip wait for the postcard hand-off and the sheet (v.settled). The camera
// used to run inside the drop, so moving the drop earlier would have moved it.
function render(v) {
  if (v !== view || !v.beat || !v.data) return;
  const rows = friendRows(v.data.friends, v.answer, v.date);
  const key = JSON.stringify([rows.map((r) => [r.friendId, r.guess.lat, r.guess.lng]), v.stored]);
  if (key === v.key) return;
  v.key = key;
  v.rows = rows;
  v.expanded = false;
  v.centered = null;
  clearFriendFocus(); // a fresh drop has no focused friend
  const fade = beatTiming('friends');
  rows.forEach((row, i) => {
    const pin = friendPin(i);
    const discColor = SEAL_DISCS[row.seal?.disc];
    pin.seal = Boolean(discColor);
    // Full and dimmed artwork: Pin.update shows the dimmed one for every friend
    // except the focused (raised) one. A friend with no seal disc has no
    // identity colour to mix, so it keeps its one texture.
    const initial = row.seal?.initials || row.initial;
    pin.badgeMaps = { full: badgeFor('friend', initial, discColor), dim: discColor ? badgeFor('friend', initial, discColor, true) : null };
    pin.badge.material.map = pin.badgeMaps.dim || pin.badgeMaps.full;
    setGlow(pin, false);
    pin.drop(latLngToVec3(row.guess.lat, row.guess.lng));
    // The recap keeps its quick appear; the reveal fades on the friends beat.
    const beatFade = v.mode === 'reveal';
    pin.appearDur = beatFade ? fade.dur / 1000 : 0.14;
    pin.t = beatFade && !fade.dur ? 0 : -i * 0.08; // a light stagger, nearest first
    pin.sealName = row.name || '';
    pin.friendBullseye = Boolean(row.bullseye); // ring badge at the true point, no move, no burst
  });
  releasePins(rows.length);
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
  v.reservedStrip = false;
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
  v.centered = null;
  frameAllFriends(v);
}

// The full reveal framing: the answer plus every true point.  Also the way
// back from a friend fly-to, so it runs on demand, outside the framedKey guard.
function frameAllFriends(v) {
  // A close guess frames tight on the two pins; with friends on the globe,
  // hold the minimum range so their pins stay in view too.
  if (state.targetDist < FRIEND_MIN_DIST) state.targetDist = FRIEND_MIN_DIST;
  // Frame the answer and every seal's true point: the player's guess and each
  // friend's.  The solver takes globe-local unit vectors; v.answer and
  // v.localGuess are {lat, lng}.  Passing them raw gave NaN yaw/pitch and
  // dist 14 (the giant atmosphere disc, no globe or pins).  Seals sit on
  // their true points, so no displaced position feeds the solver.
  frameAnswerCenteredRevealPoints(
    latLngToVec3(v.answer.lat, v.answer.lng),
    [v.localGuess, ...v.rows.map((row) => row.guess)].map((guess) => latLngToVec3(guess.lat, guess.lng)),
  );
}

// The recap's strip between its bar and card, measured now (the card's height
// can change), from the elements daily-game registered in review-shared.
function recapStrip() {
  return reviewEls?.bar && reviewEls?.card ? safeStrip(reviewEls.bar, reviewEls.card) : null;
}

// The recap's way back from a friend fly-to: exactly what daily-game's
// syncRecapFriends does with the toggle on, the answer centred with the
// player's guess and every friend in frame, in the recap strip.
function frameRecapAll(v, strip) {
  const mine = reviewDay().results?.[v.slot]?.guess;
  const friends = v.data?.friends || [];
  const guesses = [...(mine ? [mine] : []), ...friends.map((f) => f.guess)];
  frameAnswerCenteredRevealPoints(
    latLngToVec3(v.answer.lat, v.answer.lng),
    guesses.map((g) => latLngToVec3(g.lat, g.lng)),
    strip,
  );
}

// A chip tap: fly to that friend's seal, or back to the full framing when it
// is already the centred one.  The reveal and the recap differ only in strip.
function flyToFriend(v, i) {
  if (v !== view || !v.settled || !v.rows?.[i]) return;
  const plan = planFriendFlight({ mode: v.mode, centered: v.centered, friendId: v.rows[i].friendId, revealStrip, recapStrip });
  if (!plan) return;
  v.centered = plan.centered;
  if (plan.back) {
    clearFriendFocus(); // back to the full framing: the friend is dimmed again
    if (v.mode === 'recap') frameRecapAll(v, plan.strip); else frameAllFriends(v);
    return;
  }
  const { lat, lng } = v.rows[i].guess;
  frameRevealOnPoint(latLngToVec3(lat, lng), FRIEND_MIN_DIST, plan.strip);
}

function mountStrip(v, showNudge = false) {
  const strip = v.strip || document.createElement('div');
  strip.className = 'friends-strip';
  v.reservedStrip = false; // a reserved placeholder is now the real strip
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
  const mine = v.localGuess ? friendRows([{ friendId: 'you', displayName: 'You', guess: v.localGuess }], v.answer, v.date)[0] : null;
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
    // A chip tap raises that friend's seal to the top of the friends and pulses it once.
    chip.addEventListener('click', () => { if (pinPool[i]) raiseFriendSeal(pinPool[i]); showPopover(v, i); flyToFriend(v, i); });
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

// A tap on the reveal.  A cluster with a buried seal spreads (or collapses);
// any other tap selects the topmost friend seal under the finger, as before.
// True if the tap was used.  The full friends list stays reachable through the
// chips row (its own "+N" button) and the "Friends this round" board.
function pickFriend(x, y) {
  const v = view;
  if (!v?.settled || !v.rows?.length) return false;
  if (tapSealCluster(x, y)) return true;
  let best = -1;
  let bestD = PIN_HIT;
  v.rows.forEach((row, i) => {
    const pin = pinPool[i];
    if (!pin.root.visible || reviewFacing(latLngToVec3(row.guess.lat, row.guess.lng)) <= 0) return;
    for (const part of [pin.core, pin.badge]) {
      const [sx, sy] = screenOf(part.getWorldPosition(_w));
      const d = Math.hypot(sx - x, sy - y);
      // Ties go to the seal drawn on top (higher render order).
      if (d < bestD || (d === bestD && best >= 0 && pin.badgeOrder > pinPool[best].badgeOrder)) { best = i; bestD = d; }
    }
  });
  if (best < 0) return false;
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
  for (const pin of [...pinPool, firstPin]) {
    if (!pin || pin.state === 'idle') continue;
    if (pin.glowUntil && now > pin.glowUntil) setGlow(pin, false);
    pin.update(dt, state.elapsed, scale * FRIEND_PIN_SCALE * (pin.glowUntil ? 1.25 : 1));
    if (pin.state === 'idle') continue;
    // The medallion is the friend pin, centred on its true point (zero offset;
    // only a tap spread moves it, see pin.js).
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
      // Restoring: late data is still wanted, so adopt whenever the view is current.
      if (v === view && adopt(v)) render(v);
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
      if (view?.mode !== 'recap' || view.date !== date) return;
      if (adopt(view)) render(view);
      else if (view.reservedStrip) {
        // The day's pins are in and this round has none: the reserved
        // strip gives its height back instead of standing empty.
        view.strip?.remove();
        view.strip = null;
        view.reservedStrip = false;
      }
    })
    .catch(() => {});
  if (openSlot >= 0) showFriendRecap(openSlot, date);
}

export function showFriendRecap(slot, date = reviewDay().date) {
  clearFriends();
  const day = reviewDay();
  const v = { mode: 'recap', date, slot, locationId: day.ids[slot], answer: day.selected[slot], data: null, beat: true, settled: true };
  view = v;
  if (adopt(v)) render(v);
  else if (!cachedFriendPins(date)) reserveRecapStrip(v);
}

// The strip's reserved placeholder (R1 in REPORT-POSTGAME-LOADING.md): while
// the day's friend pins are still on the wire, the recap card holds one
// strip row of empty space at the strip's final position, so the card is at
// its final height when daily-game frames the camera and the late mount
// fills a box that already exists instead of growing the bottom-anchored
// card upward. mountStrip reuses this element when the pins land; a fetch
// that comes back with no pins for the day removes it (enterFriendReview).
function reserveRecapStrip(v) {
  if (!reviewEls?.card) return;
  const strip = document.createElement('div');
  strip.className = 'friends-strip friends-strip-reserved';
  strip.setAttribute('aria-hidden', 'true');
  reviewEls.card.querySelector('.recap-band').after(strip);
  v.strip = strip;
  v.reservedStrip = true;
}

// Back in the foreground on the recap: a friend may have played or accepted
// meanwhile, so refetch the pins and repaint if the same recap is still up.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const v = view;
  if (!v || v.mode !== 'recap' || state.gameMode === 'reveal') return;
  const date = v.date;
  fetchFriendPins(date).then(() => {
    if (view === v && adopt(v)) render(v);
  }).catch(() => {});
});

setFriendLayer({ update: updateFriends, clear: clearFriends, pick: pickFriend, recap: showFriendRecap });
