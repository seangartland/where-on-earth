import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const customize = readFileSync(new URL('../src/account/customize.js', import.meta.url), 'utf8');
const identity = readFileSync(new URL('../src/account/identity.js', import.meta.url), 'utf8');

test('the Seal catalog is split into Disc, Motif, Ring sections in that order, before Topper', () => {
  const sealBlock = identity.match(/Seal: \{([\s\S]*?)\n  \},/)[1];
  // Disc is built from the shared seal palette; the others are literal lists.
  const order = [...sealBlock.matchAll(/^\s{4}(\w+): (?:\[|Object\.keys\(SEAL_DISCS\))/gm)].map((match) => match[1]);
  assert.deepEqual(order.slice(0, 3), ['Disc', 'Motif', 'Ring']);
  assert.deepEqual(order, ['Disc', 'Motif', 'Ring', 'Topper']);
});

test('the Seal tab renders one labeled section per catalog group, in catalog order', () => {
  assert.match(customize, /Object\.entries\(IDENTITY_CATALOG\.Seal\)\.map\(\(\[section, items\]\) => `<section class="customize-section"><h3 class="customize-section-head">\$\{section\}<\/h3>\$\{gridHtml\(items\)\}<\/section>`\)/);
  assert.match(customize, /class="customize-sections customize-scroll"/);
});

test('every Seal tile previews the real avatar render, not a letter swatch', () => {
  assert.doesNotMatch(customize, /customize-seal-swatch/);
  assert.doesNotMatch(customize, /name\.slice\(0, 1\)/);
  assert.match(customize, /if \(kind === 'Seal'\) return `<i class="customize-seal-preview" data-seal-preview="\$\{id\}" aria-hidden="true"><\/i>`;/);
  assert.match(customize, /renderAvatar\(sealPreviewLoadout\(part, value\), 46, \{ name: profile\.displayName, level: profile\.level \}\)/);
});

test('a Seal preview swaps only the one part the tile stands for, leaving the rest of the current seal intact', () => {
  assert.match(customize, /const sealPreviewLoadout = \(part, value\) => \(\{ \.\.\.draft, \[part\]: part === 'topper' && value === 'none' \? null : value \}\);/);
});

test('each Seal section keeps exactly one equipped tile: isEquipped compares one field per part, never two', () => {
  assert.match(customize, /const \[part, value\] = id\.split\(':'\); return \(part === 'topper' \? \(draft\.topper \|\| 'none'\) : draft\[part\]\) === value;/);
});

test('the loading skeleton reserves the same per-section layout as the loaded Seal tab', () => {
  assert.match(customize, /Object\.entries\(IDENTITY_CATALOG\.Seal\)\.map\(\(\[section, items\]\) => `<section class="customize-section"><h3 class="customize-section-head">\$\{section\}<\/h3><div class="customize-grid" aria-hidden="true">\$\{'<i><\/i>'\.repeat\(items\.length\)\}<\/div><\/section>`\)/);
});

test('Banners and Titles keep honest previews, and Ink is removed', () => {
  assert.match(customize, /if \(kind === 'Banners'\) return `<i class="banner-swatch" data-card="\$\{id\}" aria-hidden="true"><\/i>`;/);
  assert.doesNotMatch(customize, /kind === 'Outline'|data-kind="Outline"|>Ink<|IDENTITY_CATALOG\.Outline/);
  assert.match(customize, /return `<i class="identity-preview-title" aria-hidden="true">\$\{escapeHtml\(name\)\}<\/i>`;/);
});
