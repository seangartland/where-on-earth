import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');

function loadReset(name) {
  const start = source.indexOf(`function ${name}() {`);
  assert.notEqual(start, -1, `${name} is defined`);
  const end = source.indexOf('\n}', start) + 2;
  return new Function('ui', 'roundFriendsWidget', `${source.slice(start, end)}; return { ${name}, widget: () => roundFriendsWidget };`);
}

function element(textContent = '', hidden = false, children = ['stale']) {
  return {
    textContent,
    hidden,
    children,
    replaceChildren() { this.children = []; },
  };
}

test('entering a Sketch reveal clears prior score surfaces before Scoring…', () => {
  const ui = {
    revealName: element('Old place'), score: element('1,000'), components: element('', false, ['old components']),
    best: element('Best 1,000', false), revealFriends: element('', false, ['You 1,000', 'Gabe 900']),
  };
  let destroyed = 0;
  const reset = loadReset('resetRevealCard')(ui, { destroy() { destroyed++; } });
  reset.resetRevealCard();
  assert.equal(destroyed, 1);
  assert.equal(reset.widget(), null);
  assert.equal(ui.revealName.textContent, '');
  assert.equal(ui.score.textContent, 'Scoring…');
  assert.deepEqual(ui.components.children, []);
  assert.equal(ui.best.textContent, '');
  assert.equal(ui.best.hidden, true);
  assert.deepEqual(ui.revealFriends.children, []);
});

test('switching Sketch result rounds clears old friend chips before async replacement', () => {
  const ui = { resultRoundFriends: element('', false, ['You 800', 'Gabe 700']) };
  let destroyed = 0;
  const reset = loadReset('resetResultRoundFriends')(ui, { destroy() { destroyed++; } });
  reset.resetResultRoundFriends();
  assert.equal(destroyed, 1);
  assert.equal(reset.widget(), null);
  assert.deepEqual(ui.resultRoundFriends.children, []);
});

test('the two transition paths reset before their new content is painted', () => {
  assert.match(source, /path\.style\.fill = `\$\{drawInkColor\(\)\}47`;\n  resetRevealCard\(\);\n  ui\.reveal\.hidden = false/);
  assert.match(source, /host\.clearReveal\(\);\n  resetResultRoundFriends\(\);\n  renderResultCard\(entry, entry\.score\);/);
});
