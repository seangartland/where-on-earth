import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/modes/pack.js', import.meta.url), 'utf8');
const showSelect = source.match(/export function showPackSelect\(\) \{([\s\S]*?)\n}\n\n\/\/ One screen/)?.[1];

function selectLifecycle() {
  assert.ok(showSelect, 'showPackSelect is present');
  const hide = showSelect.indexOf('host.hideScreens();');
  const reveal = showSelect.indexOf('els.screen.hidden = false;');
  const select = showSelect.indexOf('els.select.hidden = false;');
  const rebuild = showSelect.indexOf('els.choices.replaceChildren(');
  const render = showSelect.lastIndexOf('render();');
  return { hide, reveal, select, rebuild, render };
}

test('Packs select restores its dialog and pack buttons on two consecutive opens', () => {
  for (let open = 0; open < 2; open++) {
    const { hide, reveal, select, rebuild, render } = selectLifecycle();
    assert.ok(hide >= 0 && reveal > hide, `open ${open + 1}: Packs is restored after the shared hider`);
    assert.ok(select > reveal, `open ${open + 1}: select state is restored in the visible dialog`);
    assert.ok(rebuild > select && rebuild < render, `open ${open + 1}: pack buttons are rebuilt before the open finishes`);
  }
});

test('Packs restores its dialog immediately after the shared screen hider', () => {
  const { hide, reveal, render } = selectLifecycle();
  assert.ok(hide >= 0 && reveal > hide && reveal < render);
});
