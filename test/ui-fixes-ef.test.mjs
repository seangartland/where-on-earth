import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const customize = readFileSync(new URL('../src/account/customize.js', import.meta.url), 'utf8');
const progression = readFileSync(new URL('../src/account/progression-view.mjs', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');

test('home progression renders its seal on the Passport cover and refreshes after saving', () => {
  assert.match(passport, /passportEls\.coverSeal\.replaceChildren\(renderAvatar\(profile\.loadout\?\.avatar, PASSPORT_COVER_SEAL_SIZE/);
  assert.match(customize, /window\.dispatchEvent\(new CustomEvent\('progression-loadout-change', \{ detail: \{ loadout: savedLoadout \} \}\)\)/);
  assert.match(progression, /renderAvatar\(profile\.loadout\?\.avatar, sealSize/);
  assert.doesNotMatch(css, /\.home-id/);
  assert.match(css, /\.passport-seal \{[^}]*width: 68px; height: 68px;/s);
});

test('home Passport card has no height floor now the stamp row is gone (Sean, 2026-12-06)', () => {
  const homePassport = css.match(/\.start-screen \.passport \{([^}]*)\}/)?.[1];
  assert.match(homePassport, /min-height: 0; padding: 12px 12px 14px;/);
  assert.doesNotMatch(homePassport, /(?<!-)height:/);
});

test('the Passport cover identity cuts the XP explainer copy (approved lean, 2026-12-06)', () => {
  const copy = 'Earn XP in the Daily. The closer your guesses, the more you earn.';
  assert.equal(passport.split(copy).length - 1, 0);
  assert.doesNotMatch(passport, /profile-xp-explainer/);
});
