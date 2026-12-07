import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ACHIEVEMENTS, ACHIEVEMENT_SEALS } from '../account-worker/src/progression.js';
import { achievementBadgeSvg } from '../src/meta/achievement-badges.mjs';

test('every live achievement has a unique monogram within its category', () => {
  const seen = new Set();
  for (const [id, category] of ACHIEVEMENTS) {
    const [monogram] = ACHIEVEMENT_SEALS[id] || [];
    assert.match(monogram || '', /^[A-Z0-9]{1,2}$/, `${id} has a one or two character monogram`);
    const key = `${category}:${monogram}`;
    assert.equal(seen.has(key), false, `${id} duplicates ${key}`);
    seen.add(key);
  }
  assert.equal(Object.keys(ACHIEVEMENT_SEALS).length, ACHIEVEMENTS.length);
});

test('the shared renderer has no achievement-specific branches', () => {
  const source = achievementBadgeSvg.toString();
  assert.doesNotMatch(source, /first-departure|perfect-itinerary|around-the-world/);
  assert.match(source, /category, monogram, tierValue, earned, secret/);
});

test('a secret seal is blank even when monogram and tier data are supplied', () => {
  const svg = achievementBadgeSvg('breadth', 'AW', 6, false, true);
  assert.doesNotMatch(svg, /pp-ach-monogram|pp-ach-tier/);
  assert.match(svg, /pp-ach-seal-breadth/);
});

test('the client carries no achievement-specific seal branches', () => {
  const source = readFileSync(new URL('../src/meta/achievement-badges.mjs', import.meta.url), 'utf8');
  const renderer = source.slice(source.indexOf('export function achievementBadgeSvg'), source.indexOf('export function achievementModalViewModel'));
  assert.doesNotMatch(renderer, /SECRET_ACHIEVEMENT_IDS|ACHIEVEMENT_SEALS/);
});
