import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sheet = readFileSync(new URL('../src/account/sheet.js', import.meta.url), 'utf8');

test('the Seal catalog is split into Disc, Motif, Ring sections in that order, before Topper', () => {
  const sealBlock = sheet.match(/Seal: \{([\s\S]*?)\n  \},/)[1];
  const order = [...sealBlock.matchAll(/^\s{4}(\w+): \[/gm)].map((match) => match[1]);
  assert.deepEqual(order.slice(0, 3), ['Disc', 'Motif', 'Ring']);
  assert.deepEqual(order, ['Disc', 'Motif', 'Ring', 'Topper']);
});

test('the Seal tab renders one labeled section per catalog group, in catalog order', () => {
  assert.match(sheet, /Object\.entries\(IDENTITY_CATALOG\.Seal\)\.map\(\(\[section, items\]\) => `<section class="customize-section"><h3 class="customize-section-head">\$\{section\}<\/h3>\$\{gridHtml\(items\)\}<\/section>`\)/);
  assert.match(sheet, /class="customize-sections customize-scroll"/);
});

test('every Seal tile previews the real avatar render, not a letter swatch', () => {
  assert.doesNotMatch(sheet, /customize-seal-swatch/);
  assert.doesNotMatch(sheet, /name\.slice\(0, 1\)/);
  assert.match(sheet, /if \(kind === 'Seal'\) return `<i class="customize-seal-preview" data-seal-preview="\$\{id\}" aria-hidden="true"><\/i>`;/);
  assert.match(sheet, /renderAvatar\(sealPreviewLoadout\(part, value\), 46, \{ name: profile\.displayName, level: profile\.level \}\)/);
});

test('a Seal preview swaps only the one part the tile stands for, leaving the rest of the current seal intact', () => {
  assert.match(sheet, /const sealPreviewLoadout = \(part, value\) => \(\{ \.\.\.draft, \[part\]: part === 'topper' && value === 'none' \? null : value \}\);/);
});

test('each Seal section keeps exactly one equipped tile: isEquipped compares one field per part, never two', () => {
  assert.match(sheet, /const \[part, value\] = id\.split\(':'\); return \(part === 'topper' \? \(draft\.topper \|\| 'none'\) : draft\[part\]\) === value;/);
});

test('the loading skeleton reserves the same per-section layout as the loaded Seal tab', () => {
  assert.match(sheet, /Object\.entries\(IDENTITY_CATALOG\.Seal\)\.map\(\(\[section, items\]\) => `<section class="customize-section"><h3 class="customize-section-head">\$\{section\}<\/h3><div class="customize-grid" aria-hidden="true">\$\{'<i><\/i>'\.repeat\(items\.length\)\}<\/div><\/section>`\)/);
});

test('Banners, Ink, and Titles tiles were already honest previews and stay untouched', () => {
  assert.match(sheet, /if \(kind === 'Banners'\) return `<i class="banner-swatch" data-card="\$\{id\}" aria-hidden="true"><\/i>`;/);
  assert.match(sheet, /if \(kind === 'Outline'\) return `<i class="outline-swatch" aria-hidden="true" style="--outline-ink:\$\{DRAW_INKS\.find\(\(\[inkId\]\) => inkId === id\)\?\.\[2\]\}"><\/i>`;/);
  assert.match(sheet, /return `<i class="identity-preview-title" aria-hidden="true">\$\{escapeHtml\(name\)\}<\/i>`;/);
});
