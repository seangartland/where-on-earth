import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const bootScript = html.match(/<script>\s*(window\.__bootStage = 'page parsed';[\s\S]*?)<\/script>/)?.[1];

function errorHandler() {
  const listeners = {};
  const logged = [];
  const window = {
    addEventListener(type, handler) { listeners[type] = handler; },
  };
  vm.runInNewContext(bootScript, {
    window,
    document: { getElementById() { return null; }, createElement() { return { appendChild() {}, setAttribute() {}, addEventListener() {} }; }, body: { appendChild() {} } },
    setTimeout() {},
    setInterval() {},
    clearInterval() {},
    location: { reload() {} },
    console: { error(message) { logged.push(message); } },
    String,
  });
  return { handler: listeners.error, logged, window };
}

test('boot error handler suppresses only failed Umami analytics resources', () => {
  assert.ok(bootScript, 'finds the index.html boot error handler');
  const { handler, logged } = errorHandler();
  handler({ message: '', target: { tagName: 'SCRIPT', src: 'https://umami.seangartland.com/script.js' } });
  handler({ message: '', target: { tagName: 'IMG', src: 'https://cdn.example/marker.png' } });
  assert.deepEqual(logged, []);
});

test('boot error handler identifies non-image resource failures while preserving JS errors', () => {
  const { handler, logged, window } = errorHandler();
  handler({ message: '', target: { tagName: 'LINK', href: 'https://cdn.example/styles/game.css?v=42' } });
  handler({ message: 'Unexpected token', filename: 'https://app.example/src/main.js' });
  assert.deepEqual(logged, ['ERR: resource load LINK game.css', 'ERR: Unexpected token @ main.js']);
  assert.deepEqual([...window.__errLog], ['ERR: resource load LINK game.css', 'ERR: Unexpected token @ main.js']);
});
