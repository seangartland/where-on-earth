// Measures the recap card head/score geometry for a one-line and a
// two-line location title, before touching any CSS, to confirm where and
// when the reported overlap happens.
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = new URL('../', import.meta.url).pathname;
const OUT = new URL('./', import.meta.url).pathname;
const variant = process.argv[2] || 'before';

const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2' };
const domainsFile = '/tmp/woe-overlap-webgl-domains.txt';
fs.writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = crypto.createHash('sha256').update(fs.readFileSync(domainsFile)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname === 'woe-account.gartland-79.workers.dev' || url.hostname === 'api.where-on.earth') return route.fulfill({ json: {} });
  if (url.hostname !== 'game.local') return route.abort();
  const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
  if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
  try { return route.fulfill({ body: fs.readFileSync(`${ROOT}${path}`), contentType: mime[path.split('.').pop()] || 'application/octet-stream' }); }
  catch { return route.fulfill({ status: 404, body: 'not found' }); }
});
await page.goto('https://game.local/', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__booted, null, { timeout: 180000 });
await page.waitForSelector('#boot[hidden]', { state: 'attached', timeout: 180000 });
const cdp = await context.newCDPSession(page);
const shot = async (path) => fs.writeFileSync(path, Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

const checkRecap = async (label, clue) => {
  const result = await page.evaluate(async (clue) => {
    const { state } = await import('/src/core/state.js');
    const { distanceScore } = await import('/src/game/scoring.js');
    const item = { ...state.selected[0], clue, fact: state.selected[0]?.fact || 'Test fact.' };
    state.selected = [item, ...state.selected.slice(1)];
    const kms = [950, 1180, 870, 742, 1000];
    state.daily.results = kms.map((km) => ({ guess: { lat: 1, lng: 2 }, distance: km, distanceExact: km, base: Math.round(distanceScore(km)), score: Math.round(distanceScore(km)), postcard: { kind: 'miss' } }));
    state.daily.round = 4;
    state.daily.complete = true;
    const { enterReview, openRecap } = await import('/src/modes/daily-game.js');
    enterReview();
    openRecap(0);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const head = document.querySelector('.recap-head h3');
    const band = document.querySelector('.recap-band');
    const scoreLine = document.querySelector('.score-line');
    const headRect = head.getBoundingClientRect();
    const bandRect = band.getBoundingClientRect();
    const scoreRect = scoreLine.getBoundingClientRect();
    return {
      headLines: head.textContent,
      headRect: { top: headRect.top, bottom: headRect.bottom, height: headRect.height },
      bandRect: { top: bandRect.top, bottom: bandRect.bottom, height: bandRect.height },
      scoreRect: { top: scoreRect.top, bottom: scoreRect.bottom },
      overlapPx: headRect.bottom - scoreRect.top,
    };
  }, clue);
  fs.writeFileSync(`${OUT}${variant}-${label}.json`, `${JSON.stringify(result, null, 2)}\n`);
  await shot(`${OUT}${variant}-${label}-390.png`);
  return result;
};

const oneLine = await checkRecap('one-line', 'Lima, Peru \u{1F1F5}\u{1F1EA}');
const twoLine = await checkRecap('two-line', 'Abu Dhabi, United Arab Emirates \u{1F1E6}\u{1F1EA}');

const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
fs.writeFileSync(`${OUT}${variant}-result.json`, `${JSON.stringify({ errors, overflow }, null, 2)}\n`);
await browser.close();
fs.rmSync(domainsFile, { force: true });
if (errors.length) { console.error(JSON.stringify(errors, null, 2)); process.exit(1); }
console.log(JSON.stringify({ oneLine, twoLine }, null, 2));
