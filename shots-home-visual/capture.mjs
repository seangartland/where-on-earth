// Foreground capture for the production Clear glass home.
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = '/home/hatch/workspace/map-game/woe-home-tile-build/';
const OUT = `${ROOT}shots-home-visual/`;
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2' };
const domainsFile = '/tmp/woe-home-visual-webgl-domains.txt';
fs.writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = crypto.createHash('sha256').update(fs.readFileSync(domainsFile)).digest('hex');
const sizes = [844, 700];

const browser = await chromium.launch({
  // Default is foreground per the review brief. CI or a display-less sandbox
  // can set HOME_CAPTURE_HEADLESS=1 without changing the capture page.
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
    try { return route.fulfill({ body: fs.readFileSync(ROOT + path), contentType: MIME[path.split('.').pop()] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });
}

async function seed(page) {
  await page.evaluate(async () => {
    const locations = await (await fetch('assets/locations.json')).json();
    const ids = locations.filter((item) => item.image && Number(item.lat) >= -60).slice(0, 30).map((item) => item.id);
    const visits = Object.fromEntries(ids.map((id, index) => [id, 500 + index]));
    localStorage.setItem('where-on-earth-passport-v1', JSON.stringify({ v: 2, visits, order: ids, meta: {} }));
  });
}

async function readBrightness(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('#globe');
    const panels = [...document.querySelectorAll('.home-panels > button, .home-panels > .passport')];
    const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
    if (!canvas || !gl || !panels.length) return null;
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let total = 0;
    let count = 0;
    for (const panel of panels) {
      const rect = panel.getBoundingClientRect();
      const x0 = Math.max(0, Math.floor(rect.left / innerWidth * canvas.width));
      const x1 = Math.min(canvas.width, Math.ceil(rect.right / innerWidth * canvas.width));
      const y0 = Math.max(0, Math.floor((innerHeight - rect.bottom) / innerHeight * canvas.height));
      const y1 = Math.min(canvas.height, Math.ceil((innerHeight - rect.top) / innerHeight * canvas.height));
      for (let y = y0; y < y1; y += 12) for (let x = x0; x < x1; x += 12) {
        const offset = (y * canvas.width + x) * 4;
        total += pixels[offset] * .2126 + pixels[offset + 1] * .7152 + pixels[offset + 2] * .0722;
        count += 1;
      }
    }
    return count ? total / count : null;
  });
}

const report = [];
for (const height of sizes) {
  const context = await browser.newContext({ viewport: { width: 390, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await routePage(page);
  await page.goto('https://game.local/index.html');
  await page.waitForFunction(() => !document.getElementById('pack-button')?.disabled, null, { timeout: 45000 });
  await seed(page);
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('pack-button')?.disabled && !document.querySelector('.passport')?.hidden, null, { timeout: 45000 });
  let brightest = await readBrightness(page);
  for (let sample = 0; sample < 12; sample += 1) {
    await page.waitForTimeout(500);
    const brightness = await readBrightness(page);
    if (brightness != null && (brightest == null || brightness > brightest)) brightest = brightness;
  }
  const metrics = await page.evaluate(() => {
    const start = document.querySelector('.start-screen');
    const passport = document.querySelector('.home-panels > .passport')?.getBoundingClientRect();
    return { scrolls: start.scrollHeight > start.clientHeight + 1, passport: passport && { width: passport.width, height: passport.height } };
  });
  const name = `home-default-390x${height}.png`;
  await page.screenshot({ path: `${OUT}${name}`, timeout: 60000 });
  report.push({ home: 'default', name, height, globeBrightness: brightest, ...metrics, errors });
  await context.close();
}
fs.writeFileSync(`${OUT}report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
