import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
const interaction = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');

test('draw header follows the Pin pattern: meta row, then the clue line', () => {
  assert.match(html, /<div class="draw-header-meta"><span id="draw-round">Round 1 of 5<\/span><\/div><strong id="draw-clue"><\/strong>/);
  assert.doesNotMatch(html, /draw-quit/);
  assert.match(css, /\.draw-header-meta \{ display: flex;/);
  assert.match(css, /\.draw-header strong \{ display: block; overflow: hidden;/);
});

test('the globe hint never shows through under the draw controls', () => {
  assert.match(css, /body:has\(#draw-ui:not\(\[hidden\]\)\) #hud \{ opacity: 0; \}/);
});

test('guidance text has one home per phase, routed by setMessage', () => {
  assert.match(interaction, /const target = ui\.controls\.hidden \? ui\.message : ui\.controlMessage;/);
  assert.doesNotMatch(interaction, /ui\.controlMessage\.textContent = 'Draw one closed loop\.'; setMessage/);
  assert.doesNotMatch(interaction, /ui\.controlMessage\.textContent = 'Drag to spin/);
});
