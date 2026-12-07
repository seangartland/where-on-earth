// Home vertical-Passport verification capture (brief: BRIEF-HOME-VERTICAL.md).
// Run from the repo root: node shots-vertical/capture.mjs
// Pattern copied from woe-home-spec-build/shots-spec/capture.mjs and
// retargeted to this workdir, trimmed to one signed-in, seeded state (the
// level block needs a profile) at the three required sizes.
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = '/home/hatch/workspace/map-game/woe-home-passport-vertical-build/';
const OUT = ROOT;
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2' };

const domainsFile = '/tmp/woe-home-vertical-webgl-domains.txt';
fs.writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = crypto.createHash('sha256').update(fs.readFileSync(domainsFile)).digest('hex');

const SIZES = [
  { height: 844, viewport: { width: 390, height: 844 } },
  { height: 700, viewport: { width: 390, height: 700 } },
  { height: 560, viewport: { width: 375, height: 560 } },
];

const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`],
});

async function routePage(page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'cdn.jsdelivr.net') return route.abort();
    if (url.hostname.includes('wikimedia') || url.hostname.includes('wikipedia')) {
      return route.fulfill({ body: fs.readFileSync(`${ROOT}favicon-idea1.png`), contentType: 'image/png' });
    }
    // The signed-in level block fetches /v1/progression from the account
    // API; mocked here so the level line, bar and XP text actually render.
    if (url.hostname === 'api.where-on.earth') {
      if (url.pathname === '/v1/progression') {
        return route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ displayName: 'Traveler', level: 7, xpIntoLevel: 220, levelSpan: 400, xpToNext: 180, loadout: null }),
        });
      }
      return route.fulfill({ status: 404, body: 'not found' });
    }
    if (url.hostname !== 'game.local') return route.abort();
    const path = url.pathname.replace(/^\//, '') || 'index.html';
    try { return route.fulfill({ body: fs.readFileSync(ROOT + path), contentType: MIME[path.split('.').pop()] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });
}

async function waitReady(page) {
  await page.waitForFunction(() => {
    const pack = document.getElementById('pack-button');
    return pack && !pack.disabled;
  }, null, { timeout: 45000 });
}

async function playableIds(page, count) {
  return page.evaluate(async (n) => {
    const locs = await (await fetch('assets/locations.json')).json();
    const ok = locs.filter((l) => {
      if (typeof l.image !== 'string' || !l.image || l.image.includes('No_image_available')) return false;
      const lat = Number(l.lat);
      if (Number.isFinite(lat) && lat < -60) return false;
      if (typeof l.country === 'string' && l.country.toLowerCase().includes('antarctica')) return false;
      return true;
    });
    return ok.slice(0, n).map((l) => l.id);
  }, count);
}

async function seedPassport(page, ids) {
  await page.evaluate((ids) => {
    const visits = {}; const order = []; const meta = {};
    ids.forEach((id, i) => {
      visits[id] = 500 + i * 10;
      order.push(id);
      if (i < 12) meta[id] = { e: 2, b: 800, d: 40 + i, f: '2026-10-20', t: Date.now() - i * 1000 };
    });
    localStorage.setItem('where-on-earth-passport-v1', JSON.stringify({ v: 2, visits, order, meta }));
  }, ids);
}

async function seedSignedIn(page) {
  await page.evaluate(() => {
    localStorage.setItem('where-on-earth-account-v1', JSON.stringify({
      _v: 1,
      accountId: 'acct_verify',
      sessionToken: 'tok_verify',
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      displayName: 'Traveler',
      emailHint: 't***@example.com',
      deviceId: 'dev_verify',
      lastSyncAt: 0,
      merged: false,
    }));
  });
}

const report = [];

for (const size of SIZES) {
  const context = await browser.newContext({ viewport: size.viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  await routePage(page);

  await page.goto('https://game.local/index.html');
  await waitReady(page);
  await seedPassport(page, await playableIds(page, 30));
  await seedSignedIn(page);
  await page.goto('https://game.local/index.html');
  await waitReady(page);
  await page.waitForTimeout(500);

  // Idle window to catch deferred console/page errors and let the signed-in
  // progression fetch resolve and repaint the level block.
  await page.waitForTimeout(2000);

  const metrics = await page.evaluate(() => {
    const h1 = document.querySelector('.start-screen h1');
    const rect = h1?.getBoundingClientRect();
    const startScreen = document.querySelector('.start-screen');
    const passport = document.querySelector('.start-screen .passport');
    const passportRect = passport && !passport.hidden ? passport.getBoundingClientRect() : null;
    const stack = document.querySelector('#pack-button')?.getBoundingClientRect();
    return {
      glyphBoxTop: rect ? rect.top : null,
      scrollHeight: startScreen?.scrollHeight ?? null,
      clientHeight: startScreen?.clientHeight ?? null,
      passportVisible: Boolean(passportRect),
      passportWidth: passportRect ? passportRect.width : null,
      passportHeight: passportRect ? passportRect.height : null,
      packTop: stack ? stack.top : null,
      levelXp: document.querySelector('[data-passport="level-xp"]')?.textContent ?? null,
      levelNum: document.querySelector('[data-passport="level-num"]')?.textContent ?? null,
    };
  });

  const name = `home-vertical-${size.height}.png`;
  await page.screenshot({ path: `${OUT}${name}`, timeout: 60000 });

  report.push({
    name,
    height: size.height,
    ...metrics,
    scrolls: metrics.scrollHeight != null && metrics.clientHeight != null ? metrics.scrollHeight - metrics.clientHeight > 1 : null,
    pageErrors,
    consoleErrors,
  });

  await context.close();
}

fs.writeFileSync(`${OUT}shots-vertical/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
