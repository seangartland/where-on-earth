#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'shots-customize-sections');
mkdirSync(out, { recursive: true });
const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };
const profile = {
  displayName: 'Sean Gartland', level: 4, xpIntoLevel: 80, xpToNext: 80, levelSpan: 160, totalXp: 400,
  loadout: { avatar: { v: 2, initials: 'SG', disc: 'navy', motif: 'globe', ring: 'level', topper: null }, titleId: 'traveler', cardId: 'true-navy', outlineId: 'ink-gold', levelTwoTitle: null },
  achievements: [], achievementDefinitions: [], stats: { dailies: 4, averageScore: 900, bestScore: 1200, bullseyes: 1, postcards: 6, bestStreak: 2, countries: 4 },
};
const domainsFile = '/tmp/woe-customize-sections-domains.txt';
writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = createHash('sha256').update(readFileSync(domainsFile)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', headless: true, args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`] });

async function captureAt(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  let delayCustomizer = false;
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('where-on-earth-account-v1', JSON.stringify({ _v: 1, accountId: 'customize_capture', sessionToken: 'capture', expiresAt: Date.now() + 86400000, deviceId: 'dev_capture', merged: true })));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'woe-account.gartland-79.workers.dev' || url.hostname === 'api.where-on.earth') {
      if (url.pathname === '/v1/progression') {
        if (delayCustomizer) await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
        return route.fulfill({ json: profile });
      }
      if (url.pathname === '/v1/friends') return route.fulfill({ json: { me: { displayName: profile.displayName }, friends: [] } });
      if (url.pathname === '/v1/progression/loadout') return route.fulfill({ json: {} });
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
  await page.evaluate(async () => { const sheet = await import('/src/account/sheet.js'); await sheet.openAccountSheet(document.body); });
  await page.waitForSelector('.account-open-profile');
  await page.locator('.account-open-profile').click();
  await page.waitForSelector('.passport-screen:not([hidden])');
  await page.waitForSelector('.account-customize', { timeout: 30000 });
  delayCustomizer = true;
  await page.getByRole('button', { name: 'Customize', exact: true }).click();
  await page.waitForSelector('.customizer-loading', { timeout: 30000 });
  const before = await page.evaluate(() => {
    const panel = document.querySelector('.account-panel');
    const heading = document.querySelector('.customizer h2');
    const grid = document.querySelector('.customize-grid');
    return { panelTop: panel?.getBoundingClientRect().top, panelBottom: panel?.getBoundingClientRect().bottom, headingTop: heading?.getBoundingClientRect().top, gridTop: grid?.getBoundingClientRect().top };
  });
  await page.waitForSelector('.customizer:not(.customizer-loading)', { timeout: 30000 });
  const after = await page.evaluate(() => {
    const panel = document.querySelector('.account-panel');
    const heading = document.querySelector('.customizer h2');
    const grid = document.querySelector('.customize-grid');
    return { panelTop: panel?.getBoundingClientRect().top, panelBottom: panel?.getBoundingClientRect().bottom, headingTop: heading?.getBoundingClientRect().top, gridTop: grid?.getBoundingClientRect().top };
  });
  const sections = await page.evaluate(() => [...document.querySelectorAll('.customize-section')].map((section) => {
    const heading = section.querySelector('.customize-section-head')?.textContent;
    const tiles = [...section.querySelectorAll('[data-identity]')].map((button) => {
      const svg = button.querySelector('.customize-seal-preview svg');
      const discCircle = svg ? [...svg.querySelectorAll('circle')].filter((circle) => /^#/.test(circle.getAttribute('fill') || '')).pop() : null;
      return { id: button.dataset.identity, selected: button.classList.contains('selected'), hasSvgPreview: Boolean(svg), discFill: discCircle?.getAttribute('fill') || null };
    });
    return { heading, selectedCount: tiles.filter((tile) => tile.selected).length, tiles };
  }));
  await page.screenshot({ path: resolve(out, `passport-customize-seal-${width}x${height}.png`), fullPage: false });
  const layoutStable = ['panelTop', 'panelBottom', 'headingTop', 'gridTop'].every((key) => Math.abs(before[key] - after[key]) < 0.1);
  await context.close();
  return { width, height, errors, before, after, layoutStable, gridCount: await page.locator('.customize-grid').count().catch(() => sections.reduce((n, s) => n + 1, 0)), sections };
}

const results = [];
for (const [width, height] of [[390, 844], [390, 700]]) results.push(await captureAt(width, height));
await browser.close();
writeFileSync(resolve(out, 'result.json'), `${JSON.stringify(results, null, 2)}\n`);

const discColors = results[0].sections.find((s) => s.heading === 'Disc')?.tiles.map((t) => t.discFill) || [];
const distinctDiscColors = new Set(discColors.filter(Boolean)).size;
const sectionOrder = results[0].sections.map((s) => s.heading);
const oneSelectedPerSection = results[0].sections.every((s) => s.selectedCount === 1);
const allHaveSvgPreview = results[0].sections.every((s) => s.tiles.every((t) => t.hasSvgPreview));
const anyErrors = results.some((r) => r.errors.length);
const anyLayoutUnstable = results.some((r) => !r.layoutStable);

console.log(JSON.stringify({ sectionOrder, discColors, distinctDiscColors, oneSelectedPerSection, allHaveSvgPreview, anyErrors, anyLayoutUnstable, layoutStableByViewport: results.map((r) => ({ size: `${r.width}x${r.height}`, layoutStable: r.layoutStable })) }, null, 2));

if (anyErrors || anyLayoutUnstable || distinctDiscColors !== 4 || !oneSelectedPerSection || !allHaveSvgPreview || sectionOrder[0] !== 'Disc' || sectionOrder[1] !== 'Motif' || sectionOrder[2] !== 'Ring') {
  throw new Error('verification failed, see result.json');
}
