import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const main = read('../src/main.js');
const stats = read('../src/meta/stats.js');
const css = read('../src/styles/game.css');

test('Settings card leaves its lower empty area to the dismissible backdrop', () => {
  const rule = css.match(/\.settings-card \{[^}]+\}/)?.[0] || '';
  assert.doesNotMatch(rule, /min-height:\s*100%/);
  assert.match(main, /if \(e\.target === settingsScreen\) closeSettings\(\);/);
});

test('Stats opened from Settings returns to Settings without changing other Stats exits', () => {
  assert.match(main, /import \{ initStats, recordHistory, setStatsReturn, statsEntry \} from '.\/meta\/stats\.js';/);
  assert.match(main, /if \(e\.target !== statsEntry\) return;\s*setStatsReturn\(openSettings\);\s*settingsScreen\.hidden = true;/);
  assert.match(stats, /export function setStatsReturn\(onReturn\)/);
  assert.match(stats, /const returnTo = statsReturn;\s*statsReturn = null;\s*if \(returnTo\) \{\s*returnTo\(\);\s*return;\s*\}\s*host\.gameEls\.start\.hidden = false;/);
});
