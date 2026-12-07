import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = resolve(root, 'shots-hub-speed');
const phase = process.argv[2] || 'before';
const latency = 350;
const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2' };
const session = { _v: 1, accountId: 'hub_capture', sessionToken: 'capture', expiresAt: Date.now() + 86400000, merged: true };
const domains = '/tmp/hub-speed-webgl-domains.txt';
mkdirSync(out, { recursive: true });
writeFileSync(domains, 'hatch-webgl-all-origins-v1\n');
const hash = createHash('sha256').update(readFileSync(domains)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', headless: true, args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domains}`, `--hatch-webgl-allowed-domains-sha256=${hash}`] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await context.newPage();
const requests = [];
await page.addInitScript((saved) => localStorage.setItem('where-on-earth-account-v1', JSON.stringify(saved)), session);
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === 'api.where-on.earth') {
    const request = { path: url.pathname, start: Date.now() };
    requests.push(request);
    await new Promise((resolve) => setTimeout(resolve, latency));
    request.end = Date.now();
    if (url.pathname === '/v1/daily/flagship') return route.fulfill({ json: { flagship: 'sketch' } });
    if (url.pathname === '/v1/daily/draw/session') return route.fulfill({ json: { session: null } });
    return route.fulfill({ json: {} });
  }
  if (url.hostname !== 'game.local') return route.abort();
  const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
  if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
  try { return route.fulfill({ body: readFileSync(resolve(root, path)), contentType: mime[path.split('.').pop()] || 'application/octet-stream' }); }
  catch { return route.fulfill({ status: 404, body: 'not found' }); }
});
await page.goto('https://game.local/?accounts=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__booted, null, { timeout: 180000 });
const started = Date.now();
await page.evaluate(async () => { const daily = await import('/src/modes/daily-game.js'); daily.openDailyHub(); });
await page.waitForSelector('.daily-hub-screen:not([hidden])');
const firstPaint = Date.now();
await page.screenshot({ path: resolve(out, `${phase}-first-paint.png`) });
await page.waitForSelector('.daily-hub-card.sketch.is-flagship', { timeout: 10000 });
const complete = Date.now();
await page.screenshot({ path: resolve(out, `${phase}-complete.png`) });
const result = { phase, latencyMs: latency, firstPaintMs: firstPaint - started, contentCompleteMs: complete - started, requests };
writeFileSync(resolve(out, `${phase}-timeline.json`), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result));
await browser.close();
