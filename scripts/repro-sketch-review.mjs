#!/usr/bin/env node
// Reproduction harness for BRIEF-SKETCH-REVIEW.md: seeds a completed Daily
// Sketch session in the production row shape, opens the Daily hub in a real
// browser, taps the Sketch Review button, and captures what actually
// happens. Also calls openDailySketch directly so a thrown error (swallowed
// by the hub's own try/catch) prints to the log.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'shots-sketch-review');
mkdirSync(out, { recursive: true });
const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };

const domainsFile = '/tmp/woe-sketch-review-domains.txt';
writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = createHash('sha256').update(readFileSync(domainsFile)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', headless: true, args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await context.newPage();

page.on('pageerror', (err) => console.log('[pageerror]', err.message));
page.on('console', (msg) => { if (msg.type() === 'error') console.log('[console.error]', msg.text()); });

// A completed server row exactly as account-worker/src/friends.js's
// drawSessionShape() returns it: camelCase keys, completedAt as a raw
// epoch-ms integer (row.completed_at, not an ISO string), rounds with only
// {slot, points, location, shape, size, total}.
let serverRow = null;
let sessionPostCount = 0;

await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === 'api.where-on.earth') {
    if (url.pathname === '/v1/daily/flagship') return route.fulfill({ json: { flagship: 'pin' } });
    if (url.pathname === '/v1/daily/draw/session' && route.request().method() === 'POST') {
      sessionPostCount += 1;
      return route.fulfill({ json: { session: serverRow } });
    }
    if (url.pathname === '/v1/daily/draw/session') return route.fulfill({ json: { session: serverRow } });
    if (url.pathname === '/v1/daily/draw/friends') return route.fulfill({ json: { friends: [] } });
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
  }
  if (url.hostname !== 'game.local') return route.abort();
  const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
  if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
  try { return route.fulfill({ body: readFileSync(resolve(root, path)), contentType: mime[path.split('.').pop()] || 'application/octet-stream' }); }
  catch { return route.fulfill({ status: 404, body: 'not found' }); }
});

await page.goto('https://game.local/', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__booted, null, { timeout: 180000 });

// Seed a signed-in device whose only copy of today's completed Sketch is the
// production server row: completedAt is row.completed_at, a raw epoch-ms
// integer (Date.now() on the worker), never an ISO string, and each round is
// exactly {slot, points, location, shape, size, total} with no nested score.
const seeded = await page.evaluate(async () => {
  const { localDateKey } = await import('/src/core/format.js');
  const pool = await fetch('assets/draw-targets.json').then((r) => r.json());
  const ids = pool.targets.filter((t) => t.eligible !== false).slice(0, 5).map((t) => t.id);
  const points = [[2.12, 48.85], [2.5, 48.9], [2.2, 49.1], [2.12, 48.85]];
  const date = localDateKey();
  const row = {
    date, seedVersion: 1, targetIds: ids,
    rounds: [
      { slot: 0, points, location: 300, shape: 300, size: 283, total: 883 },
      { slot: 1, points, location: 320, shape: 280, size: 200, total: 800 },
      { slot: 2, points, location: 310, shape: 290, size: 200, total: 800 },
      { slot: 3, points, location: 300, shape: 300, size: 200, total: 800 },
      { slot: 4, points, location: 300, shape: 300, size: 200, total: 800 },
    ],
    startedAt: Date.now() - 600000,
    completedAt: Date.now(),
    total: 4083,
  };
  localStorage.setItem('where-on-earth-account-v1', JSON.stringify({ _v: 1, sessionToken: 'repro-token', expiresAt: Date.now() + 86400000, accountId: 'repro-user' }));
  return { date, ids, row };
});
serverRow = seeded.row;
console.log('Signed-in device, server-only completed session:', JSON.stringify(seeded, null, 2));

// Open the Daily hub and screenshot the Sketch card with its Review button.
await page.click('#play-button');
await page.waitForSelector('.daily-hub-card.sketch .daily-hub-action');
const actionText = await page.textContent('.daily-hub-card.sketch .daily-hub-action');
console.log('Sketch card action label:', actionText);
await page.screenshot({ path: resolve(out, 'hub-before-390x844.png') });

// Tap Review and observe what actually happens.
await page.click('.daily-hub-card.sketch .daily-hub-action');
await page.waitForTimeout(1500);
const after = await page.evaluate(() => ({
  hubHidden: document.querySelector('.daily-hub-screen')?.hidden,
  drawResultsHidden: document.getElementById('draw-results')?.hidden,
  drawUiHidden: document.getElementById('draw-ui')?.hidden,
  resultScore: document.getElementById('draw-result-score')?.textContent,
  resultLabel: document.getElementById('draw-result-label')?.textContent,
  gameMode: window.__gameModeForDebug || null,
}));
console.log('After tapping Review:', JSON.stringify(after, null, 2));
console.log('POST /v1/daily/draw/session count after one Review open (must be 0, no refire):', sessionPostCount);
await page.screenshot({ path: resolve(out, 'after-review-tap-390x844.png') });

// Call openDailySketch directly so a thrown/rejected error (swallowed by the
// hub's own try/catch) prints here with its real message and stack.
const direct = await page.evaluate(async (ids) => {
  const { localDateKey } = await import('/src/core/format.js');
  const { openDailySketch } = await import('/src/modes/daily-draw.js');
  const pool = await fetch('assets/draw-targets.json').then((r) => r.json());
  try {
    await openDailySketch({ date: localDateKey(), targets: pool.targets });
    return { ok: true };
  } catch (error) {
    return { ok: false, message: error.message, stack: error.stack };
  }
}, seeded.ids);
console.log('Direct openDailySketch call result:', JSON.stringify(direct, null, 2));

// Scenario 2: the Daily hub's own pool read (draw-mode.js's getDrawPool())
// is empty because assets/draw-targets.json has not resolved yet (slow
// network, or the fetch's own .catch(() => {}) swallowed a failure). The
// hub's Sketch card is not gated on that fetch, so Review stays tappable.
console.log('\n--- Scenario 2: main draw pool unavailable when Review is tapped ---');
const page2 = await context.newPage();
page2.on('pageerror', (err) => console.log('[page2 pageerror]', err.message));
page2.on('console', (msg) => { if (msg.type() === 'error') console.log('[page2 console.error]', msg.text()); });
await page2.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === 'api.where-on.earth') return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
  if (url.hostname !== 'game.local') return route.abort();
  const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
  if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
  if (path === 'assets/draw-targets.json' || path === 'assets/draw-targets-small.json') return route.abort();
  try { return route.fulfill({ body: readFileSync(resolve(root, path)), contentType: mime[path.split('.').pop()] || 'application/octet-stream' }); }
  catch { return route.fulfill({ status: 404, body: 'not found' }); }
});
await page2.goto('https://game.local/', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page2.waitForFunction(() => window.__booted, null, { timeout: 180000 });
await page2.evaluate((row) => {
  const sessions = { [row.date]: row };
  localStorage.setItem('where-on-earth-daily-draw-v1', JSON.stringify(sessions));
}, seeded.row);
await page2.click('#play-button');
await page2.waitForSelector('.daily-hub-card.sketch .daily-hub-action');
console.log('Scenario 2 Sketch card action label:', await page2.textContent('.daily-hub-card.sketch .daily-hub-action'));
await page2.screenshot({ path: resolve(out, 'scenario2-hub-before-390x844.png') });
await page2.click('.daily-hub-card.sketch .daily-hub-action');
await page2.waitForTimeout(800);
await page2.screenshot({ path: resolve(out, 'scenario2-flash-390x844.png') });
await page2.waitForTimeout(700);
const after2 = await page2.evaluate(() => ({
  hubHidden: document.querySelector('.daily-hub-screen')?.hidden,
  drawResultsHidden: document.getElementById('draw-results')?.hidden,
}));
console.log('Scenario 2 after tapping Review (pool permanently unavailable, expected to stay on the hub):', JSON.stringify(after2, null, 2));
await page2.screenshot({ path: resolve(out, 'scenario2-after-390x844.png') });

// Scenario 3: the pool fetch is merely slow (the real-world case: a 3.95MB
// assets/draw-targets.json on a slow connection), not failed. The fix makes
// getDrawPool() await the in-flight load instead of snapshotting it empty,
// so Review should wait and then open normally once the pool arrives.
console.log('\n--- Scenario 3: main draw pool merely slow when Review is tapped ---');
const page3 = await context.newPage();
page3.on('pageerror', (err) => console.log('[page3 pageerror]', err.message));
page3.on('console', (msg) => { if (msg.type() === 'error') console.log('[page3 console.error]', msg.text()); });
await page3.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === 'api.where-on.earth') return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
  if (url.hostname !== 'game.local') return route.abort();
  const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
  if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
  if (path === 'assets/draw-targets.json') {
    await new Promise((r) => setTimeout(r, 1500));
    return route.fulfill({ body: readFileSync(resolve(root, path)), contentType: 'application/json' });
  }
  try { return route.fulfill({ body: readFileSync(resolve(root, path)), contentType: mime[path.split('.').pop()] || 'application/octet-stream' }); }
  catch { return route.fulfill({ status: 404, body: 'not found' }); }
});
await page3.goto('https://game.local/', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page3.waitForFunction(() => window.__booted, null, { timeout: 180000 });
await page3.evaluate((row) => {
  const sessions = { [row.date]: row };
  localStorage.setItem('where-on-earth-daily-draw-v1', JSON.stringify(sessions));
}, seeded.row);
await page3.click('#play-button');
await page3.waitForSelector('.daily-hub-card.sketch .daily-hub-action');
const tapStart = Date.now();
await page3.click('.daily-hub-card.sketch .daily-hub-action'); // tapped while the pool fetch is still in flight
await page3.waitForFunction(() => document.getElementById('draw-results')?.hidden === false, null, { timeout: 10000 });
const waitedMs = Date.now() - tapStart;
const after3 = await page3.evaluate(() => ({
  hubHidden: document.querySelector('.daily-hub-screen')?.hidden,
  drawResultsHidden: document.getElementById('draw-results')?.hidden,
  resultScore: document.getElementById('draw-result-score')?.textContent,
}));
console.log(`Scenario 3 after tapping Review during a slow pool load (waited ${waitedMs}ms):`, JSON.stringify(after3, null, 2));
await page3.screenshot({ path: resolve(out, 'scenario3-after-390x844.png') });

await browser.close();
console.log(`Wrote screenshots to ${out}/`);
