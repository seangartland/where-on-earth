import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../src/account/sheet.js', import.meta.url), 'utf8');
const identity = readFileSync(new URL('../src/account/identity.js', import.meta.url), 'utf8');

test('the cover has a fourth page edge that opens the Achievements page', () => {
  const edgeButtons = [...passport.matchAll(/data-pp-open="(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual(edgeButtons, ['postcards', 'friends', 'record', 'achievements']); // Sketch gallery cut, Sean 2026-12-11
  assert.match(passport, /data-pp-page="achievements"/);
});

test('the Achievements page header eyebrow reads Passport, not Passport Record', () => {
  const achievementsPage = passport.match(/<section class="pp-paper pp-page" data-pp-page="achievements"[^]*?<\/section>/)?.[0];
  assert.ok(achievementsPage, 'achievements page markup found');
  assert.match(achievementsPage, /<p class="pp-page-eyebrow">Passport<\/p>/);
  assert.doesNotMatch(achievementsPage, /Passport Record/);
});

test('the Record page renders only the stat grid: no achievements preview, no View cabinet button', () => {
  assert.doesNotMatch(passport, /pp-open-cabinet/);
  assert.doesNotMatch(passport, /traveler-achievement-preview/);
  assert.doesNotMatch(passport, /View cabinet/);
  assert.match(passport, /ppEls\.record\.innerHTML = `<p class="pp-page-eyebrow">Your travel record<\/p><div class="traveler-stats pp-stats">/);
});

test('the achievement cabinet is gone from the account sheet along with its only caller', () => {
  assert.doesNotMatch(sheet, /openCabinetSheet/);
  assert.doesNotMatch(sheet, /renderCabinet/);
  assert.doesNotMatch(passport, /openCabinetSheet/);
});

test('IDENTITY_CATALOG is exported so the Achievements modal can build the Unlocks chip', () => {
  assert.match(identity, /export const IDENTITY_CATALOG = \{/);
});

test('no em dashes anywhere in the new achievement surfaces', () => {
  const badges = readFileSync(new URL('../src/meta/achievement-badges.mjs', import.meta.url), 'utf8');
  for (const [name, source] of [['passport.js', passport], ['sheet.js', sheet], ['identity.js', identity], ['achievement-badges.mjs', badges]]) {
    assert.doesNotMatch(source, /—/, `${name} has no em dashes`);
  }
});
