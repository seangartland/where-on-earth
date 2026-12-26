import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');

test('standings seal rule outranks the base friend-seal rule for background and colour', () => {
  const base = css.indexOf('\n.draw-friend-seal {');
  assert.notEqual(base, -1, 'base .draw-friend-seal rule exists');
  assert.match(
    css,
    /\n\.draw-standings-row \.draw-standings-seal \{[^}]*background: var\(--ink, #f3e7d3\)[^}]*color: var\(--seal-text, #231a05\)/,
    'standings seal is scoped under .draw-standings-row (two classes beat one)',
  );
  assert.doesNotMatch(css, /\n\.draw-standings-seal \{/, 'no bare single-class standings seal rule left to lose the cascade');
  assert.match(css.slice(base, css.indexOf('}', base)), /background: #f3e7d3/, 'base rule left unchanged');
});
