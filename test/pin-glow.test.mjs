import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  DIM_KEEP, DIM_NAVY, SEAL_DISC_COLORS, SEAL_DISC_DIMMED, dimSealColor, isFocusedFriend, relativeLuminance,
} from '../src/account/seal-palette.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

// Pin glow treatment (Opus 2026-12-22, ruled Adopt 2026-12-24). The renderer
// bakes colours into canvas textures, so the 65/35 mix is derived in JS.

test('the dim mix is 65 percent identity colour, 35 percent app navy, in srgb', () => {
  assert.equal(DIM_NAVY, '#0B1220');
  assert.equal(DIM_KEEP, 0.65);
  assert.equal(dimSealColor('#ffffff'), '#aaacb1');
  assert.equal(dimSealColor('#000000'), '#04060b');
  assert.equal(dimSealColor(DIM_NAVY), DIM_NAVY.toLowerCase(), 'navy mixed with navy is navy');
});

test('every palette colour has a precomputed dimmed disc equal to its 65/35 mix', () => {
  assert.deepEqual(Object.keys(SEAL_DISC_DIMMED), Object.keys(SEAL_DISC_COLORS));
  const navy = rgb(DIM_NAVY);
  for (const [id, hex] of Object.entries(SEAL_DISC_COLORS)) {
    const want = rgb(hex).map((c, i) => Math.round(c * 0.65 + navy[i] * 0.35));
    assert.deepEqual(rgb(SEAL_DISC_DIMMED[id]), want, `${id} dims to its 65/35 mix`);
    assert.equal(dimSealColor(hex), SEAL_DISC_DIMMED[id]);
  }
});

test('dimming is opaque colour that keeps the hue and only lowers brightness', () => {
  for (const [id, hex] of Object.entries(SEAL_DISC_COLORS)) {
    const dimmed = SEAL_DISC_DIMMED[id];
    assert.match(dimmed, /^#[0-9a-f]{6}$/, `${id} is a solid hex, no alpha`);
    assert.ok(relativeLuminance(dimmed) < relativeLuminance(hex), `${id} gets darker`);
    // Hue: the dominant channel stays the dominant channel (red stays red).
    const [a, b] = [rgb(hex), rgb(dimmed)];
    assert.equal(a.indexOf(Math.max(...a)), b.indexOf(Math.max(...b)), `${id} keeps its dominant channel`);
  }
  // Distinct identities stay distinct once dimmed.
  assert.equal(new Set(Object.values(SEAL_DISC_DIMMED)).size, Object.keys(SEAL_DISC_COLORS).length);
});

test('an unparseable colour is returned unchanged rather than corrupted', () => {
  assert.equal(dimSealColor('rebeccapurple'), 'rebeccapurple');
});

test('the focused friend is exempt from dimming; every other friend is dimmed', () => {
  assert.equal(isFocusedFriend(7, 7), true);
  assert.equal(isFocusedFriend(8, 7), false);
  assert.equal(isFocusedFriend(7, null), false, 'no focus: everyone is dimmed');
  assert.equal(isFocusedFriend(7, undefined), false);
});

test('the pin picks the dimmed art unless the friend is focused, and focus clears on fly-back', () => {
  const pin = read('src/globe/pin.js');
  const friends = read('src/modes/daily-friends.js');
  assert.match(pin, /this\.badgeMaps\.dim && !isFocusedFriend\(this\.sealId, sealState\.raised\) \? this\.badgeMaps\.dim : this\.badgeMaps\.full/);
  assert.match(pin, /export function clearFriendFocus\(\) \{ sealState\.raised = null; \}/);
  // chip tap raises, the same handler flies; going back, and a fresh drop, clear it
  assert.match(friends, /raiseFriendSeal\(pinPool\[i\]\); showPopover\(v, i\); flyToFriend\(v, i\)/);
  assert.match(friends, /if \(plan\.back\) \{\s*clearFriendFocus\(\)/);
  assert.match(friends, /v\.centered = null;\s*clearFriendFocus\(\)/);
  assert.match(friends, /function clearFriends\(\)[\s\S]*clearFriendFocus\(\)/);
  // both textures exist per seal friend; a friend with no disc keeps one
  assert.match(friends, /dim: discColor \? badgeFor\('friend', initial, discColor, true\) : null/);
});

test('dimmed medallion artwork: opaque mixed fill, ring at 0.55, white initial at 0.85, same size', () => {
  const pin = read('src/globe/pin.js');
  assert.match(pin, /dimmed \? 0\.95 \* 0\.55 : 0\.95/);
  assert.match(pin, /dimmed \? dimSealColor\(discColor\)/);
  assert.match(pin, /if \(dimmed\) g\.fillStyle = 'rgba\(255,255,255,\.85\)'/);
  // size is untouched: the role scale, the crowd scale and the painted fraction stay
  assert.match(pin, /this\.sealScale = answer \|\| own \? 1 : FRIEND_SCALE/);
  assert.match(pin, /if \(kind === BADGE_KIND\.MEDALLION\) return 116 \/ 128/);
  // no desaturation or transparency filter anywhere in the friend path
  assert.doesNotMatch(pin, /desaturat|grayscale/i);
});

test('the own medallion keeps size, ring and opacity and gains only the contact shadow', () => {
  const pin = read('src/globe/pin.js');
  assert.match(pin, /g\.shadowColor = 'rgba\(0,0,0,\.45\)'/);
  assert.match(pin, /g\.shadowOffsetY = 1 \* pxPerPt/);
  assert.match(pin, /g\.shadowBlur = 3 \* pxPerPt/);
  assert.match(pin, /const shadowOn = this\.isOwn && this\.badgeKind === BADGE_KIND\.MEDALLION/);
  assert.match(pin, /this\.shadow\.renderOrder = this\.badgeOrder - 0\.02/);
  // the cream ring is still the full-opacity 0.95 rim, and the own badge is not dimmed
  assert.match(pin, /rgba\(246,237,216,\$\{dimmed \? 0\.95 \* 0\.55 : 0\.95\}\)/);
  assert.match(pin, /makeMedallionTexture\(round \? String\(round\) : initials, drawInkColor\(\)\)/);
  assert.match(pin, /this\.badgeOrder = own \? 9 : 8/);
});

test('no halo or aura remains on any pin, and the review limb fade follows the new marks', () => {
  const pin = read('src/globe/pin.js');
  const review = read('src/modes/daily-game.js');
  assert.doesNotMatch(pin, /this\.halo|haloDiameter/);
  assert.doesNotMatch(review, /pin\.halo/);
  assert.match(review, /\[pin\.answerDarkRing, pin\.answerPingCasing, pin\.answerPing\]/);
});

test('plain answer dot: dark ring 2 pt at 0.85 outside the dot, no gap; a bullseye gets neither ring nor ping', () => {
  const pin = read('src/globe/pin.js');
  assert.match(pin, /const ANSWER_NAVY = '#0B1220'/);
  assert.match(pin, /const ANSWER_DARK_RING_PT = 2/);
  assert.match(pin, /const dotMarks = glow && !this\.bullseyeMode && this\.tip\.visible/);
  // the ring's centre line sits half a stroke outside the dot's radius: inner edge on the dot
  assert.match(pin, /placeRing\(this\.answerDarkRing, dotRadiusPt \+ ANSWER_DARK_RING_PT \/ 2, ANSWER_DARK_RING_PT\)/);
  assert.match(pin, /this\.answerDarkRing\.material\.opacity = 0\.85 \* appear \* fade/);
  // the dot radius used for the ring is the dot's own (0.018 : 0.068 of the 1.0 S clamp), unchanged
  assert.match(pin, /this\.core\.scale\.setScalar\(glow \? badgeWidth \* \(0\.018 \/ 0\.068\) \* \(1 \+ flash \* 0\.25\)/);
  assert.match(pin, /\(badgeWidth \/ ptToTip\) \* \(0\.018 \/ 0\.068\) \* \(1 \+ flash \* 0\.25\)/);
  // the shipped bullseye ring and burst are untouched
  assert.match(pin, /const ringOn = this\.isAnswer && this\.bullseyeMode && this\.tip\.visible/);
  assert.match(pin, /placeRing\(this\.bullseyeRing, this\.bullseyeRingRadius, BULLSEYE_RING_PT\)/);
  assert.match(pin, /placeRing\(this\.burstRing, this\.bullseyeRingRadius, BULLSEYE_RING_PT, burst\.scale\)/);
});

test('ping layering: map, line, friends, own medallion, answer dot and dark ring, ping', () => {
  const pin = read('src/globe/pin.js');
  const reveal = read('src/globe/reveal.js');
  const order = (re) => Number(pin.match(re)[1]);
  const casing = Number(reveal.match(/answerLineCasing\.renderOrder = ([\d.]+)/)[1]);
  const line = Number(reveal.match(/answerLine\.renderOrder = ([\d.]+)/)[1]);
  const shadow = order(/this\.shadow\.renderOrder = ([\d.]+);/);
  const dark = order(/this\.answerDarkRing\.renderOrder = ([\d.]+);/);
  const pingCasing = order(/this\.answerPingCasing\.renderOrder = ([\d.]+);/);
  const ping = order(/this\.answerPing\.renderOrder = ([\d.]+);/);
  const dot = order(/this\.core\.renderOrder = (\d+);\s*this\.core\.material\.transparent/);
  assert.ok(casing < line, 'the casing sits under the light stroke');
  assert.ok(line < 8, 'the line is under every friend (8 to 8.9)');
  assert.ok(shadow < 9 && shadow > 8.9, 'the own shadow is over the friends, under the own medallion (9)');
  assert.ok(dark < dot || dark > 9, 'the dark ring is over the own medallion');
  assert.ok(dark > 9 && dot > 9 && pingCasing > dot && ping > pingCasing, 'dot and ring over the medallion, ping on top of them');
});

test('the line gets a 1 pt navy casing at 0.6 under the existing light stroke, own pin only', () => {
  const reveal = read('src/globe/reveal.js');
  assert.match(reveal, /color: '#0B1220',\s*linewidth: 2\.4 \+ 2,[\s\S]*opacity: 0\.6/);
  assert.match(reveal, /linewidth: 2\.4, \/\/ CSS pixels/, 'the existing light stroke is unchanged');
  assert.match(reveal, /get: \(\) => answerLine\.geometry/, 'the casing follows the line geometry and draw range');
  // friends have no line: nothing in the friends module draws one
  assert.doesNotMatch(read('src/modes/daily-friends.js'), /LineSegments2|LineGeometry/);
});

test('Sketch is untouched: the shared palette gained exports only', () => {
  const palette = read('src/account/seal-palette.js');
  assert.match(palette, /export const SEAL_DISC_COLORS = Object\.freeze\(\{\s*red: '#D9302A'/);
  for (const file of ['src/modes/draw-mode.js', 'src/modes/daily-draw.js', 'src/modes/daily-draw-friends.js']) {
    assert.doesNotMatch(read(file), /dimSealColor|SEAL_DISC_DIMMED|answerPing|clearFriendFocus/, `${file} does not use the pin glow helpers`);
  }
});
