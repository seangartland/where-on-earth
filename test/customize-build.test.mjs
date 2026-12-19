import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const customize = readFileSync(new URL('../src/account/customize.js', import.meta.url), 'utf8');
const identity = readFileSync(new URL('../src/account/identity.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');

test('customizer has three data-driven tabs and no Ink option or save action', () => {
  assert.match(identity, /  Seal: \{/);
  assert.match(identity, /    Disc: Object\.keys\(SEAL_DISCS\)\.map\(\(disc\) => \[`disc:\$\{disc\}`/);
  assert.match(identity, new RegExp(String.raw`    Ring: \[\[`));
  assert.doesNotMatch(identity, /Motif:|motif:/);
  for (const kind of ['Titles', 'Banners']) assert.match(identity, new RegExp(`  ${kind}: \\[`));
  assert.doesNotMatch(identity, />Ink<|IDENTITY_CATALOG\.Outline/);
  assert.match(customize, /class="customize-grid/);
  assert.doesNotMatch(customize, /account-save-avatar/);
});

test('customizer posts the complete loadout immediately and keeps the tab state', () => {
  assert.match(customize, /authedApi\('\/v1\/progression\/loadout', \{ method: 'POST', body: \{ avatar: draft, titleId: loadout\.titleId, cardId: loadout\.cardId, outlineId: loadout\.outlineId \} \}\)/);
  assert.match(customize, /if \(!await save\(\)\) \{ if \(kind === 'Seal'\) draft\[field\] = prior; else loadout\[field\] = prior; \}/);
  assert.match(customize, /let kind = 'Seal'/);
});

test('locked items remain disabled and the latest selection receives the check and live strip', () => {
  assert.match(customize, /\$\{owned\(id\) \? '' : 'disabled'\}/);
  assert.match(customize, /customize-check/);
  assert.match(customize, /customize-strip/);
  // The Sketch line follows the saved seal disc (the draft just posted).
  assert.match(customize, /syncDrawInk\(\{ avatar: draft \}, profile\.displayName\)/);
});

test('Titles render as page-edge rows: owned rows have no caption and title text is never truncated', () => {
  assert.match(customize, /const listHtml = \(choices\) => `<div class="customize-list customize-scroll">\$\{choices\.map\(tileHtml\)\.join\(''\)\}<\/div>`;/);
  assert.match(customize, /kind === 'Titles'\n        \? listHtml\(IDENTITY_CATALOG\.Titles \|\| \[\]\)/);
  assert.match(customize, /\$\{owned\(id\) \? '' : `<small>\$\{escapeHtml\(condition\)\}<\/small>`\}/);
  assert.match(customize, /aria-pressed="\$\{kind === item\}"/);
  assert.doesNotMatch(customize, /identity-preview-title/);
  assert.match(styles, /\.customize-list button > span \{ min-width: 0; color: var\(--mail-ink\); font-size: 15px; font-weight: 800; line-height: 1\.15; \}/);
  assert.doesNotMatch(styles, /\.customize-list button > span[^}]*text-overflow/);
});

test('the save path applies the saved loadout before dispatching the change event', () => {
  const save = customize.slice(customize.indexOf('const save = async () =>'), customize.indexOf('const tileHtml'));
  const post = save.indexOf("authedApi('/v1/progression/loadout'");
  const apply = save.indexOf('applyOwnLoadout(savedLoadout, profile.displayName)');
  const dispatch = save.indexOf("dispatchEvent(new CustomEvent('progression-loadout-change'");
  assert.ok(post >= 0, 'the loadout POST is still the save');
  assert.ok(apply > post, 'applyOwnLoadout runs only after the POST succeeds');
  assert.ok(dispatch > apply, 'the event is dispatched after the cache is updated');
  assert.match(save, /detail: \{ loadout: savedLoadout \}/);
});

test('the strip is the banner: data-card resolves through bannerId and the clipped swatch is gone', () => {
  assert.match(customize, /<div class="customize-strip" data-card="\$\{escapeHtml\(bannerId\(loadout\.cardId\)\)\}">/);
  assert.doesNotMatch(customize, /customize-strip-banner/);
  assert.doesNotMatch(customize, /class="banner-swatch customize-strip/);
});

test('the loading strip keeps the seal circle and two text bars without a banner swatch', () => {
  assert.match(customize, /<div class="customize-strip" aria-hidden="true"><i><\/i><span><b><\/b><small><\/small><\/span><\/div>/);
  assert.doesNotMatch(customize, /customize-strip-banner/);
});
