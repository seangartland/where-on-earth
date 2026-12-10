import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Sketch has no client-side dealer or served-history fallback', () => {
  const source = readFileSync(new URL('../src/modes/daily-draw.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /dailyDrawIds|dailyDrawTargets|dailyDrawQueue|picksForDay|healSessionTargetIds|recent-served/);
  assert.match(source, /const canonicalIds = await fetchCanonicalDrawIds\(date\);/);
  assert.match(source, /Sketch target is unavailable: \$\{missing\}/);
});

test('quarantined targets retain geometry in the shipped Sketch pool', () => {
  const targets = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url), 'utf8')).targets;
  const quarantined = targets.filter((target) => target.eligible === false);
  assert.ok(quarantined.length > 0);
  for (const target of quarantined) assert.ok(Array.isArray(target.silhouette) || Array.isArray(target.rings), target.id);
});
