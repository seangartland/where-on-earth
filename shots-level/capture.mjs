// Level-swap verification capture (BRIEF-LEVEL.md). Run from the repo root:
// node shots-level/capture.mjs
// Copied from woe-home-spec-build/shots-spec/capture.mjs for routing and
// sizes, and from woe-profile-fold-build/shots-fold/capture.mjs for the
// account API mock (progression level fields), retargeted to this workdir.
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = '/home/hatch/workspace/map-game/woe-passport-level-build/';
const OUT = ROOT;
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2' };

const domainsFile = '/tmp/woe-level-webgl-domains.txt';
fs.writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = crypto.createHash('sha256').update(fs.readFileSync(domainsFile)).digest('hex');

const SIZES = [
  { height: 844, viewport: { width: 390, height: 844 } },
  { height: 700, viewport: { width: 390, height: 700 } },
];

const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`],
});

const report = [];

for (const size of SIZES) {
  const context = await browser.newContext({ viewport: size.viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'cdn.jsdelivr.net') return route.abort();
    if (url.hostname.includes('wikimedia') || url.hostname.includes('wikipedia')) {
      return route.fulfill({ body: fs.readFileSync(`${ROOT}favicon-idea1.png`), contentType: 'image/png' });
    }
    if (url.hostname === 'api.where-on.earth') {
      if (url.pathname === '/v1/progression') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            displayName: 'Satellite Sean',
            level: 7,
            xpIntoLevel: 420,
            levelSpan: 900,
            xpToNext: 480,
            totalXp: 5620,
            loadout: { v: 2, initials: 'SS', disc: 'burgundy', motif: 'compass', ring: 'silver', topper: null, titleId: 'globetrotter', cardId: 'true-navy' },
            stats: { dailies: 42, averageScore: 812, bestScore: 4700, bullseyes: 3, postcards: 12, bestStreak: 9, countries: 18 },
            achievements: [],
            achievementDefinitions: [],
          }),
        });
      }
      if (url.pathname === '/v1/friends') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ me: { displayName: 'Satellite Sean', sharePins: true }, friends: [] }) });
      }
      return route.fulfill({ status: 404, body: '{}' });
    }
    if (url.hostname !== 'game.local') return route.abort();
    const path = url.pathname.replace(/^\//, '') || 'index.html';
    try { return route.fulfill({ body: fs.readFileSync(ROOT + path), contentType: MIME[path.split('.').pop()] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });

  await page.addInitScript(() => {
    localStorage.setItem('where-on-earth-account-v1', JSON.stringify({
      _v: 1,
      accountId: 'acct_demo',
      sessionToken: 'demo-token',
      expiresAt: Date.now() + 1000 * 60 * 60 * 24,
      displayName: 'Satellite Sean',
      emailHint: 's***@example.com',
      deviceId: 'dev_demo',
      lastSyncAt: 0,
      merged: false,
    }));
  });

  await page.goto('https://game.local/index.html');
  await page.waitForFunction(() => {
    const pack = document.getElementById('pack-button');
    return pack && !pack.disabled;
  }, null, { timeout: 45000 });

  // Returning-player passport: 30 places, 12 earned (postcards), same seed
  // as the other home harnesses.
  await page.evaluate(async () => {
    const locs = await (await fetch('assets/locations.json')).json();
    const withPhoto = locs.filter((l) => l.image && !l.image.includes('No_image_available'));
    const visits = {}; const order = []; const meta = {};
    withPhoto.slice(0, 30).forEach((l, i) => {
      visits[l.id] = 500 + i * 10;
      order.push(l.id);
      if (i < 12) meta[l.id] = { e: 2, b: 800, d: 40 + i, f: '2026-10-20', t: Date.now() - i * 1000 };
    });
    localStorage.setItem('where-on-earth-passport-v1', JSON.stringify({ v: 2, visits, order, meta }));
  });
  await page.goto('https://game.local/index.html');
  await page.waitForFunction(() => {
    const pack = document.getElementById('pack-button');
    return pack && !pack.disabled && !document.querySelector('.passport')?.hidden;
  }, null, { timeout: 45000 });
  // Give the mocked progression fetch a moment to resolve and repaint the
  // level block.
  await page.waitForFunction(() => !document.querySelector('[data-passport="level-block"]')?.hidden, null, { timeout: 10000 });
  await page.waitForTimeout(500);

  const metrics = await page.evaluate(() => {
    const passport = document.querySelector('.start-screen .passport');
    const passportRect = passport ? passport.getBoundingClientRect() : null;
    const levelBlock = document.querySelector('[data-passport="level-block"]');
    const levelHead = document.querySelector('.passport-level-head');
    const levelFill = document.querySelector('[data-passport="level-fill"]');
    const levelXp = document.querySelector('[data-passport="level-xp"]');
    const headStyle = levelHead ? getComputedStyle(levelHead) : null;
    return {
      passportHeight: passportRect ? passportRect.height : null,
      levelBlockHidden: levelBlock ? levelBlock.hidden : null,
      levelHeadText: levelHead ? levelHead.textContent : null,
      levelHeadTransform: headStyle ? headStyle.textTransform : null,
      levelHeadColor: headStyle ? headStyle.color : null,
      levelFillWidth: levelFill ? levelFill.style.width : null,
      levelXpText: levelXp ? levelXp.textContent : null,
      hasCountsLine: Boolean(document.querySelector('.passport-count')),
    };
  });

  const name = `home-level-${size.height}.png`;
  await page.screenshot({ path: `${OUT}${name}` });

  report.push({ name, height: size.height, ...metrics, pageErrors, consoleErrors });
  await context.close();
}

fs.writeFileSync(`${OUT}shots-level/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
