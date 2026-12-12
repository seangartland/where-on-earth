import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const bootScript = html.match(/<script>\s*(window\.__bootStage = 'page parsed';[\s\S]*?)<\/script>/)?.[1] || '';

test('the red boot error bar is gone from the page', () => {
  assert.doesNotMatch(html, /id="err"/);
  assert.doesNotMatch(html, /#err\b/);
  assert.doesNotMatch(html, /not booted after/);
});

test('__showErr keeps diagnostics without painting anything', () => {
  const def = bootScript.match(/window\.__showErr = function \(m\) \{[\s\S]*?\n    \};/)?.[0] || '';
  assert.ok(def, 'finds the __showErr definition');
  assert.match(def, /console\.error/);
  assert.match(def, /__errLog/);
  assert.doesNotMatch(def, /getElementById\(['"]err['"]\)/);
  assert.doesNotMatch(def, /hidden\s*=\s*false/);
  assert.doesNotMatch(def, /textContent\s*\+=/);
});

test('slow boot shows a friendly, self-clearing note instead of a diagnostic', () => {
  assert.match(bootScript, /Taking longer than usual to load\. Check your connection, or tap Reload\./);
  assert.match(bootScript, /location\.reload\(\)/);
  assert.match(bootScript, /\}, 20000\);/);
  assert.doesNotMatch(bootScript, /\}, 8000\);/);
  assert.match(bootScript, /setInterval\(function \(\) \{[\s\S]*?window\.__booted[\s\S]*?clearInterval\(poll\)/);
  assert.match(bootScript, /\}, 500\);/);
});
