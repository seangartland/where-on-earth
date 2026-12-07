import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = new URL('../../', import.meta.url).pathname;
const OUT = new URL('./', import.meta.url).pathname;
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2' };
const session = { _v: 1, accountId: 'passport_capture', sessionToken: 'capture', expiresAt: Date.now() + 86400000, merged: true };
const profile = { displayName: 'Maya', level: 4, xpIntoLevel: 80, xpToNext: 80, levelSpan: 160, totalXp: 400, stats: { dailies: 4, averageScore: 900, bestScore: 1200, bullseyes: 1, postcards: 6, bestStreak: 2, countries: 4 }, loadout: { titleId: 'traveler', cardId: 'regular-route', avatar: { v: 2, initials: 'MY', disc: 'navy', motif: 'globe' } }, achievements: [], achievementDefinitions: [] };
const friends = [{ friendId: 'u_ana', displayName: 'Ana', level: 2, loadout: { titleId: 'window-seat', cardId: 'airmail', avatar: { v: 2, initials: 'AN', disc: 'burgundy', motif: 'globe' } } }];
fs.mkdirSync(OUT, { recursive: true });
const domains = '/tmp/passport-pages-webgl-domains.txt'; fs.writeFileSync(domains, 'hatch-webgl-all-origins-v1\n');
const hash = crypto.createHash('sha256').update(fs.readFileSync(domains)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domains}`, `--hatch-webgl-allowed-domains-sha256=${hash}`] });
const result = {};
for (const [width, height, label] of [[390, 844, '390x844'], [390, 700, '390x700']]) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.addInitScript((saved) => localStorage.setItem('where-on-earth-account-v1', JSON.stringify(saved)), session);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'woe-account.gartland-79.workers.dev' || url.hostname === 'api.where-on.earth') {
      if (url.pathname === '/v1/progression') return route.fulfill({ json: profile });
      if (url.pathname === '/v1/friends') return route.fulfill({ json: { friends } });
      return route.fulfill({ json: {} });
    }
    if (url.hostname !== 'game.local') return route.abort();
    const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
    if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
    try { return route.fulfill({ body: fs.readFileSync(`${ROOT}${path}`), contentType: MIME[path.split('.').pop()] || 'application/octet-stream' }); } catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });
  await page.goto('https://game.local/?accounts=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__booted, null, { timeout: 90000 });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('woe-open-passport')));
  await page.waitForSelector('.pp-cover.is-active');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}cover-${label}.png` });
  const cover = await page.evaluate(() => ({ scroll: document.querySelector('.pp-cover').scrollHeight > document.querySelector('.pp-cover').clientHeight, overflowX: document.documentElement.scrollWidth > innerWidth }));
  if (label === '390x844') for (const name of ['postcards', 'sketch', 'friends', 'record']) {
    await page.click(`[data-pp-open="${name}"]`);
    await page.waitForSelector(`.pp-page[data-pp-page="${name}"].is-active`);
    await page.screenshot({ path: `${OUT}${name}-${label}.png` });
    await page.click('.pp-page.is-active .pp-page-back');
  }
  result[label] = cover;
  await context.close();
}
fs.writeFileSync(`${OUT}result.json`, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result));
await browser.close();
