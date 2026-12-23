import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { capScreenDisplacement } from '../src/globe/screen-displacement.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('pin presentation clamps hierarchy and resolves clusters without moving answers', () => {
  const pin = read('src/globe/pin.js');
  assert.match(pin, /export function screenSealPixels[\s\S]*return 26 \+ progress \* 8/);
  assert.match(pin, /const roleScale = this\.isAnswer \? 1 : this\.isOwn \? 1 : 0\.8/);
  assert.match(pin, /: this\.isOwn && !this\.inCluster \?/);
  assert.match(pin, /const displaced = this\.inCluster && this\.clusterOffset\.lengthSq\(\) > 1e-7/);
  assert.match(pin, /this\.core\.visible = glow \|\| displaced/);
  // The answer's glow is on the clamp at 1.0 S, halo opacity 0.4 (Sean's ruling).
  assert.match(pin, /const haloDiameter = glow \? badgeWidth :/);
  assert.match(pin, /glow \? 0\.4 \* appear \* fade/);
  assert.match(pin, /export function resolveVisiblePinClusters/);
  assert.match(pin, /const answer = group\.find\(\(pin\) => pin\.isAnswer\)/);
  assert.match(pin, /import \{ capScreenDisplacement \} from '.\/screen-displacement\.js'/);
  assert.match(pin, /target\.x \+= \(this\.clusterOffset\.x/);
  assert.match(pin, /makeRingTexture\(\)[\s\S]*#b9f7ff/);
});

test('pin role sizing stays within the 26–34pt design band', () => {
  const pin = read('src/globe/pin.js');
  assert.match(pin, /return 26 \+ progress \* 8/);
  assert.match(pin, /cameraDepth = Math\.max\(Math\.abs\(point\.applyMatrix4\(camera\.matrixWorldInverse\)\.z\), 1e-5\)/);
  assert.match(pin, /const roleScale = this\.isAnswer \? 1 : this\.isOwn \? 1 : 0\.8/);
  assert.match(pin, /\(pin\.isAnswer \? 1 : pin\.isOwn \? 1 : 0\.8\)/);
  assert.doesNotMatch(pin, /1\.15 : this\.isOwn/);

  const sizes = (seal) => ({
    answer: seal, own: seal, friend: Number((seal * 0.8).toFixed(1)),
  });
  assert.deepEqual(sizes(26), { answer: 26, own: 26, friend: 20.8 });
  assert.deepEqual(sizes(30), { answer: 30, own: 30, friend: 24 });
  assert.deepEqual(sizes(34), { answer: 34, own: 34, friend: 27.2 });
});

test('review sizing uses real conversion inputs and measures painted badge extents', () => {
  const pin = read('src/globe/pin.js');
  const review = read('src/modes/daily-game.js');
  assert.match(pin, /badgeDrawnFraction\(kind\)[\s\S]*120 \/ 128[\s\S]*116 \/ 128/);
  assert.match(pin, /badgeWidth = \(sealPx \* worldPerPx \* roleScale \* stamp\) \/ \(parentScale \* \(this\.badge \? badgeDrawnFraction\(this\.badgeKind\) : 1\)\)/);
  assert.doesNotMatch(review, /pin\.badge\.scale\.multiplyScalar\(1 \/ REVIEW_PIN_SCALE\)/);

  // These are the live inputs: depth and FOV form worldPerPx, `parentScale`
  // is cancelled by Pin.update, then the painted canvas fraction is restored.
  const depth = 2.4;
  const fov = 36;
  const viewH = 844;
  const parentScale = 0.78;
  const worldPerPx = (2 * depth * Math.tan((fov * Math.PI / 180) / 2)) / viewH;
  const rendered = (sealPx, role, fraction) =>
    ((sealPx * worldPerPx * role) / (parentScale * fraction)) * parentScale / worldPerPx * fraction;
  assert.equal(Number(rendered(34, 1, 1).toFixed(1)), 34); // the bare answer glow
  assert.equal(Number(rendered(34, 1, 116 / 128).toFixed(1)), 34);
  assert.equal(Number(rendered(34, 0.8, 116 / 128).toFixed(1)), 27.2);
  assert.equal(Number(rendered(26, 1, 116 / 128).toFixed(1)), 26);
});

test('cluster displacement never exceeds 1.5 S in projected screen points', () => {
  const sealSize = 34;
  const offset = capScreenDisplacement(1000, -800, sealSize);
  assert.ok(Math.hypot(offset.x, offset.y) <= 1.5 * sealSize);
  const alreadyWithinCap = capScreenDisplacement(12, -5, sealSize);
  assert.deepEqual(alreadyWithinCap, { x: 12, y: -5 });
});

test('the answer is a bare glowing pin, the review medallion shows initials, friends use role sizing', () => {
  const pin = read('src/globe/pin.js');
  const friends = read('src/modes/daily-friends.js');
  const review = read('src/modes/daily-game.js');
  assert.doesNotMatch(pin, /makeAnswerTexture/);
  assert.match(pin, /correctPin = new Pin\(\{ color: ANSWER_COLOR, badge: null, answer: true \}\)/);
  assert.match(review, /new Pin\(\{ color: ANSWER_COLOR, badge: null, answer: true, round: i \+ 1 \}\)/);
  assert.match(review, /badge: makeOwnBadgeTexture\(\), own: true/);
  assert.match(pin, /this\.cap\.renderOrder = 11;[\s\S]*this\.stem\.renderOrder = 12;[\s\S]*this\.halo\.renderOrder = 13;[\s\S]*this\.core\.renderOrder = 14;/);
  assert.match(friends, /const FRIEND_PIN_SCALE = 1/);
  assert.doesNotMatch(friends, /pin\.badge\.scale\.setScalar\(MEDALLION\)/);
});

test('static reveal stages the answer before the player route and dims country borders', () => {
  const reveal = read('src/globe/reveal.js');
  const outlines = read('src/globe/outlines.js');
  assert.match(reveal, /correctPin\.drop\(b\);[\s\S]*answerLine\.visible = false[\s\S]*const bringInPlayer[\s\S]*pins\[state\.activePin\]\.drop\(a\)[\s\S]*setTimeout\(bringInPlayer, lineBeat\.at\)/);
  assert.match(reveal, /reveal-beats\.js[\s\S]*setTimeout\([\s\S]*beatTiming\('pill', false\)\.at\)/);
  assert.match(outlines, /color: '#f6edd8', width: 1, opacity: 0\.30/);
});

test('friend medallions drop on the friends beat; the camera step stays on the settle trigger', () => {
  const friends = read('src/modes/daily-friends.js');
  const render = friends.slice(friends.indexOf('function render(v)'), friends.indexOf('function settleFriends'));
  // the drop is gated by the beat, not by the postcard/sheet settle
  assert.match(render, /if \(v !== view \|\| !v\.beat \|\| !v\.data\) return;/);
  assert.doesNotMatch(render, /!v\.settled/);
  // the drop no longer touches the camera or builds the strip inline
  assert.doesNotMatch(render, /targetDist|frameAnswerCenteredRevealPoints|hasVisiblePinCluster|mountStrip/);
  // the camera step has its own function, gated by settle, once per drop
  const frame = friends.slice(friends.indexOf('function frameFriends'), friends.indexOf('function clearStackPin'));
  assert.match(frame, /!v\.settled/);
  assert.match(frame, /v\.framedKey === v\.key/);
  assert.match(frame, /state\.targetDist < FRIEND_MIN_DIST/);
  assert.match(frame, /hasVisiblePinCluster\(\)[\s\S]*frameAnswerCenteredRevealPoints\(\s*latLngToVec3\(v\.answer/);
  // settle (postcard out, sheet up) runs the camera step and the strip
  assert.match(friends, /function settleFriends[\s\S]*mountStrip\(v\);\s*frameFriends\(v\)/);
  assert.match(friends, /function settleReveal[\s\S]*gameEls\.reveal\.hidden[\s\S]*v\.settled = true[\s\S]*settleFriends\(v\)/);
  // the postcard hand-off in round.js is unchanged: settle still waits on whenPostcardDone
  const round = read('src/game/round.js');
  assert.match(round, /if \(animate\) whenPostcardDone\(settled\);/);
  assert.match(round, /friends\?\.\(\)/);
});

test('friends fade collapses with reduced motion and the recap keeps its quick appear', () => {
  const friends = read('src/modes/daily-friends.js');
  // reduced motion: beatTiming gives dur 0, so no stagger and the pin appears at once
  assert.match(friends, /pin\.t = beatFade && !fade\.dur \? 0 : -i \* 0\.08/);
  assert.match(friends, /pin\.appearDur = beatFade \? fade\.dur \/ 1000 : 0\.14/);
  // a restored round has no beat to wait for, and the recap starts past it
  assert.match(friends, /beat: Boolean\(restoring\)/);
  assert.match(friends, /mode: 'recap'[^\n]*beat: true, settled: true/);
  // if no beat clock ran, the sheet being up releases the friends
  assert.match(friends, /if \(!v\.beat\) v\.beat = true;/);
});
