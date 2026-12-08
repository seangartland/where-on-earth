// Foreground capture and measured alignment check for BRIEF-HOME-ALIGN.md.
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = fileURLToPath(new URL('./', import.meta.url));
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2' };
const domainsFile = '/tmp/woe-home-align-webgl-domains.txt';
fs.writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = crypto.createHash('sha256').update(fs.readFileSync(domainsFile)).digest('hex');
const heights = [844, 700];

const browser = await chromium.launch({
  headless: process.env.HOME_CAPTURE_HEADLESS === '1',
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`],
});

async function routePage(page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'cdn.jsdelivr.net') return route.abort();
    if (url.hostname.includes('wikimedia') || url.hostname.includes('wikipedia')) return route.fulfill({ body: fs.readFileSync(`${ROOT}favicon-idea1.png`), contentType: 'image/png' });
    if (url.hostname !== 'game.local') return route.abort();
    const path = url.pathname.replace(/^\//, '') || 'index.html';
    try { return route.fulfill({ body: fs.readFileSync(`${ROOT}${path}`), contentType: MIME[path.split('.').pop()] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });
}

async function seed(page) {
  await page.evaluate(async () => {
    const locations = await (await fetch('assets/locations.json')).json();
    const ids = locations.filter((item) => item.image && Number(item.lat) >= -60).slice(0, 30).map((item) => item.id);
    localStorage.setItem('where-on-earth-passport-v1', JSON.stringify({ v: 2, visits: Object.fromEntries(ids.map((id, index) => [id, 500 + index])), order: ids, meta: {} }));
  });
}

const report = [];
for (const height of heights) {
  const context = await browser.newContext({ viewport: { width: 390, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await routePage(page);
  await page.goto('https://game.local/index.html');
  await page.waitForFunction(() => !document.getElementById('pack-button')?.disabled, null, { timeout: 45000 });
  await seed(page);
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('pack-button')?.disabled && !document.querySelector('.home-panels > .passport')?.hidden, null, { timeout: 45000 });
  const metrics = await page.evaluate(() => {
    const rect = (selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return box && { top: box.top, right: box.right, bottom: box.bottom, left: box.left, width: box.width, height: box.height };
    };
    const pack = rect('#pack-button');
    const practice = rect('#survival-hub-button');
    const passport = rect('.home-panels > .passport');
    const hero = rect('#play-button');
    const seal = rect('.home-panels > .passport .passport-seal');
    const level = rect('.home-panels > .passport .passport-level-block');
    const wordmark = rect('.home-panels > .passport .passport-wordmark');
    const start = document.querySelector('.start-screen');
    const clip = (buttonSel) => {
      const btn = document.querySelector(buttonSel);
      if (!btn) return null;
      const info = btn.querySelector('.panel-info');
      const name = btn.querySelector('.mode-name');
      const desc = btn.querySelector('.mode-desc');
      const b = btn.getBoundingClientRect();
      const inside = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top - b.top, bottom: b.bottom - r.bottom, left: r.left - b.left, right: b.right - r.right, scrollW: el.scrollWidth, clientW: el.clientWidth, scrollH: el.scrollHeight, clientH: el.clientHeight }; };
      return { info: inside(info), name: inside(name), desc: inside(desc), btnScrollH: btn.scrollHeight, btnClientH: btn.clientHeight };
    };
    return {
      boxes: { pack, practice, passport, hero, seal, level, wordmark },
      deltas: pack && practice && passport ? {
        top: pack.top - passport.top,
        bottom: practice.bottom - passport.bottom,
        height: pack.height + practice.height + (practice.top - pack.bottom) - passport.height,
      } : null,
      gaps: pack && practice && passport && hero ? {
        packPractice: practice.top - pack.bottom,
        heroToRow: pack.top - hero.bottom,
        columns: passport.left - pack.right,
      } : null,
      passportGaps: seal && level && wordmark && passport ? {
        topToSeal: seal.top - passport.top,
        sealToLevel: level.top - seal.bottom,
        levelToWordmark: wordmark.top - level.bottom,
        wordmarkToBottom: passport.bottom - wordmark.bottom,
      } : null,
      chevronPresent: !!document.querySelector('.home-panels > .passport .passport-chevron'),
      passportText: document.querySelector('.home-panels > .passport')?.textContent || '',
      clipping: { pack: clip('#pack-button'), practice: clip('#survival-hub-button') },
      scrolls: start.scrollHeight > start.clientHeight + 1,
    };
  });
  const name = `home-align-390x${height}.png`;
  await page.screenshot({ path: `${OUT}${name}`, timeout: 60000 });
  report.push({ height, name, ...metrics, errors });
  await context.close();
}
fs.writeFileSync(`${OUT}report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
