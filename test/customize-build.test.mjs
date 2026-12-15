import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sheet = readFileSync(new URL('../src/account/sheet.js', import.meta.url), 'utf8');

test('customizer has three data-driven tabs and no Ink option or save action', () => {
  assert.match(sheet, /  Seal: \{/);
  assert.match(sheet, /    Disc: Object\.keys\(SEAL_DISCS\)\.map\(\(disc\) => \[`disc:\$\{disc\}`/);
  for (const section of ['Motif', 'Ring', 'Topper']) assert.match(sheet, new RegExp(`    ${section}: \\[`));
  for (const kind of ['Titles', 'Banners']) assert.match(sheet, new RegExp(`  ${kind}: \\[`));
  assert.doesNotMatch(sheet, />Ink<|IDENTITY_CATALOG\.Outline/);
  assert.match(sheet, /class="customize-grid/);
  assert.doesNotMatch(sheet, /account-save-avatar/);
});

test('customizer posts the complete loadout immediately and keeps the tab state', () => {
  assert.match(sheet, /friendApi\('\/v1\/progression\/loadout', \{ method: 'POST', body: \{ avatar: draft, titleId: loadout\.titleId, cardId: loadout\.cardId, outlineId: loadout\.outlineId \} \}\)/);
  assert.match(sheet, /if \(!await save\(\)\) \{ if \(kind === 'Seal'\) draft\[field\] = prior; else loadout\[field\] = prior; \}/);
  assert.match(sheet, /let kind = 'Seal'/);
});

test('locked items remain disabled and the latest selection receives the check and live strip', () => {
  assert.match(sheet, /\$\{owned\(id\) \? '' : 'disabled'\}/);
  assert.match(sheet, /customize-check/);
  assert.match(sheet, /customize-strip/);
  // The Sketch line follows the saved seal disc (the draft just posted).
  assert.match(sheet, /syncDrawInk\(\{ avatar: draft \}, profile\.displayName\)/);
});

test('the strip is the banner: data-card resolves through bannerId and the clipped swatch is gone', () => {
  assert.match(sheet, /<div class="customize-strip" data-card="\$\{escapeHtml\(bannerId\(loadout\.cardId\)\)\}">/);
  assert.doesNotMatch(sheet, /customize-strip-banner/);
  assert.doesNotMatch(sheet, /class="banner-swatch customize-strip/);
});

test('the loading strip keeps the seal circle and two text bars without a banner swatch', () => {
  assert.match(sheet, /<div class="customize-strip" aria-hidden="true"><i><\/i><span><b><\/b><small><\/small><\/span><\/div>/);
  assert.doesNotMatch(sheet, /customize-strip-banner/);
});
