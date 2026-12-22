import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { SEAL_DISC_COLORS, TRUTH_COLOR } from '../src/account/seal-palette.js';
import { drawInkColor, ownDrawSealInitials } from '../src/game/draw-ink.js';
import { BADGE_KIND, badgeStyle } from '../src/globe/badge-style.js';

function withStorage(run) {
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  try { run(values); } finally { delete globalThis.localStorage; }
}

function oklab(hex) {
  const rgb = hex.match(/[0-9a-f]{2}/gi).map((v) => Number.parseInt(v, 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const [r, g, b] = rgb;
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}

test('truth ice remains reserved from every seal disc in OKLab', () => {
  const truth = oklab(TRUTH_COLOR);
  for (const [name, hex] of Object.entries(SEAL_DISC_COLORS)) {
    const value = oklab(hex);
    const distance = Math.hypot(...value.map((n, i) => n - truth[i]));
    assert.ok(distance >= .25, `${name} must remain at least 0.25 OKLab from truth ice; got ${distance.toFixed(3)}`);
  }
  const cyan = Math.hypot(...oklab(SEAL_DISC_COLORS.cyan).map((n, i) => n - truth[i]));
  assert.ok(cyan >= .253 && cyan < .255, `cyan is the close documented case (${cyan.toFixed(3)})`);
});

test('badge-kind selection keeps the signed-out pill and gives signed-in players a medallion source', () => withStorage((values) => {
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.pink);
  assert.equal(ownDrawSealInitials(), null, 'signed out selects the legacy YOU pill');
  values.set('woe-draw-seal', JSON.stringify({ disc: 'cyan', initials: 'SG' }));
  assert.equal(drawInkColor(), SEAL_DISC_COLORS.cyan);
  assert.equal(ownDrawSealInitials(), 'SG', 'signed in selects the own-colour medallion');
}));

test('badge-kind selection uses a medallion or signed-out pill, and the answer carries no badge', () => {
  const pin = readFileSync(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  const daily = readFileSync(new URL('../src/modes/daily-game.js', import.meta.url), 'utf8');
  const reveal = readFileSync(new URL('../src/globe/reveal.js', import.meta.url), 'utf8');
  assert.match(pin, /export function makeOwnBadgeTexture\(round = 0\)[\s\S]*ownDrawSealInitials\(\)[\s\S]*makeMedallionTexture[\s\S]*makeBadgeTexture\('guess', round\)/);
  assert.doesNotMatch(pin, /makeAnswerTexture/, 'the square answer badge is gone (Sean, 2026-12-21)');
  assert.match(pin, /correctPin = new Pin\(\{ color: ANSWER_COLOR, badge: null, answer: true \}\)/);
  assert.match(daily, /new Pin\(\{ color: ANSWER_COLOR, badge: null, answer: true, round: i \+ 1 \}\)/);
  assert.match(reveal, /setAnswerBadgeGold\(true\)/);
  assert.doesNotMatch(reveal, /setColor\(GOLD_COLOR/);
});

test('the answer pin is the top layer, drawn after every other pin and badge', () => {
  const pin = readFileSync(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  assert.match(pin, /this\.core\.renderOrder = 14/, 'answer core draws last');
  assert.match(pin, /this\.core\.material\.transparent = true/, 'answer core joins the transparent pass so badges cannot cover it');
  assert.match(pin, /this\.isAnswer \? 0\.4 : 0\.42/, 'answer halo more transparent than other pins so the pins beneath it stay readable (Sean, 2026-12-21 evening, supersedes the brighter-halo call from earlier that day)');
});

test('badge kinds preserve authored medallions and answers, while pills retain their tint and shape', () => {
  const medallion = badgeStyle(BADGE_KIND.MEDALLION);
  const answer = badgeStyle(BADGE_KIND.ANSWER);
  const pill = badgeStyle(BADGE_KIND.PILL);
  assert.equal(medallion.materialColor, '#ffffff', 'own medallion sprite material must not tint its painted disc');
  assert.equal(answer.materialColor, '#ffffff');
  assert.equal(medallion.aspect, 1);
  assert.equal(answer.aspect, 1);
  assert.equal(pill.aspect, 0.034 / 0.075, 'legacy pill retains its wide aspect');
  assert.equal(medallion.xOffset, 0, 'medallion sits on the pin axis');
});
