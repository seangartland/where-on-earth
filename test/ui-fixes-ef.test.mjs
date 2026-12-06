import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../src/account/sheet.js', import.meta.url), 'utf8');
const progression = readFileSync(new URL('../src/account/progression-view.mjs', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');

test('home progression renders its seal on the Passport cover and refreshes after saving', () => {
  assert.match(passport, /progression\(\)\.then\(\(profile\).*renderXpBar\(profile, \{ compact: true, seal: false \}\)/s);
  assert.match(passport, /passportEls\.coverSeal\.replaceChildren\(renderAvatar\(profile\.loadout\?\.avatar, PASSPORT_COVER_SEAL_SIZE/);
  assert.match(sheet, /window\.dispatchEvent\(new CustomEvent\('progression-loadout-change'\)\)/);
  assert.match(progression, /renderAvatar\(profile\.loadout\?\.avatar, sealSize/);
  assert.match(css, /\.home-id \{[^}]*min-height: 48px/s);
  assert.match(css, /\.passport-seal \{[^}]*width: 40px; height: 40px;/s);
  assert.doesNotMatch(css, /\.home-id \.xp-bar-seal/);
});

test('home Passport card grows from a minimum height and preserves bottom stamp padding', () => {
  const homePassport = css.match(/\.start-screen \.passport \{([^}]*)\}/)?.[1];
  assert.match(homePassport, /min-height: 180px; padding: 16px 16px 22px;/);
  assert.doesNotMatch(homePassport, /(?<!-)height:/);
});

test('own traveler profile contains exactly the approved XP explainer copy', () => {
  const copy = 'Earn XP in the Daily. The closer your guesses, the more you earn.';
  assert.equal(sheet.split(copy).length - 1, 1);
  assert.match(sheet, /class="profile-xp-explainer">Earn XP in the Daily\. The closer your guesses, the more you earn\.<\/p>/);
  assert.match(css, /\.profile-xp > \.profile-xp-explainer \{ color: rgba\(var\(--rgb-mist\),\.57\); line-height: 1\.35; \}/);
});
