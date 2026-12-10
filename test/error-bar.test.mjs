import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const bootScript = html.match(/<script>\s*(window\.__bootStage = 'page parsed';[\s\S]*?)<\/script>/)?.[1];

function errorHandler() {
  const listeners = {};
  const err = { hidden: true, textContent: '' };
  const window = {
    addEventListener(type, handler) { listeners[type] = handler; },
  };
  vm.runInNewContext(bootScript, {
    window,
    document: { getElementById(id) { return id === 'err' ? err : null; } },
    setTimeout() {},
    String,
  });
  return { handler: listeners.error, err };
}

test('boot error handler suppresses only failed Umami analytics resources', () => {
  assert.ok(bootScript, 'finds the index.html boot error handler');
  const { handler, err } = errorHandler();
  handler({ message: '', target: { tagName: 'SCRIPT', src: 'https://umami.seangartland.com/script.js' } });
  handler({ message: '', target: { tagName: 'IMG', src: 'https://cdn.example/marker.png' } });
  assert.equal(err.textContent, '');
});

test('boot error handler identifies non-image resource failures while preserving JS errors', () => {
  const { handler, err } = errorHandler();
  handler({ message: '', target: { tagName: 'LINK', href: 'https://cdn.example/styles/game.css?v=42' } });
  handler({ message: 'Unexpected token', filename: 'https://app.example/src/main.js' });
  assert.equal(err.textContent, 'ERR: resource load LINK game.css\nERR: Unexpected token @ main.js\n');
});
