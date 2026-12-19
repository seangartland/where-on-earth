#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'shots-customize-build');
mkdirSync(out, { recursive: true });
const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };
const profile = {
  displayName: 'Sean Gartland', level: 4,
  loadout: { avatar: { v: 2, initials: 'SG', disc: 'navy', motif: 'globe', ring: 'level', topper: null }, titleId: 'traveler', cardId: 'true-navy', outlineId: 'ink-gold', levelTwoTitle: null },
  achievements: [], achievementDefinitions: [], stats: {},
};
const domainsFile = '/tmp/woe-customize-build-domains.txt';
writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = createHash('sha256').update(readFileSync(domainsFile)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', headless: true, args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`] });
const context = await browser.newContext({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 1 });
const page = await context.newPage();
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname === '/v1/progression') return route.fulfill({ json: profile });
  if (url.pathname === '/v1/progression/loadout') return route.fulfill({ json: {} });
  if (url.hostname !== 'game.local') return route.abort();
  const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
  if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
  try { return route.fulfill({ body: readFileSync(resolve(root, path)), contentType: mime[path.split('.').pop()] || 'application/octet-stream' }); }
  catch { return route.fulfill({ status: 404, body: 'not found' }); }
});
await page.goto('https://game.local/?accounts=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__booted, null, { timeout: 180000 });
await page.evaluate(async () => { const sheet = await import('/src/account/sheet.js'); await sheet.openCustomizerSheet(document.body); });
await page.waitForSelector('.customize-grid');
await page.screenshot({ path: resolve(out, 'seal-390x700.png') });
await page.getByRole('button', { name: 'Titles' }).click();
await page.waitForSelector('.customize-list');
await page.screenshot({ path: resolve(out, 'titles-390x700.png') });
await page.getByRole('button', { name: 'Banners' }).click();
await page.screenshot({ path: resolve(out, 'banners-390x700.png') });
await browser.close();
console.log(`Wrote ${out}/seal-390x700.png, ${out}/titles-390x700.png, and ${out}/banners-390x700.png`);
