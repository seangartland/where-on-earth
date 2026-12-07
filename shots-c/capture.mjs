import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = '/home/hatch/workspace/map-game/woe-passport-pages-design/';
const OUT = `${ROOT}shots-c/`;
fs.mkdirSync(OUT, { recursive: true });
const domainsFile = '/tmp/passport-c-webgl-domains.txt';
fs.writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = crypto.createHash('sha256').update(fs.readFileSync(domainsFile)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.hostname !== 'mockup.local') return route.abort();
  await route.fulfill({ body: fs.readFileSync(`${ROOT}MOCKUP-PASSPORT-C.html`), contentType: 'text/html' });
});
await page.goto('https://mockup.local/');
for (const [selector, name] of [['#cover .device', '01-cover-390x700.png'], ['#postcards .device', '02-postcards-390.png'], ['#record .device', '03-record-390.png']]) {
  await page.locator(selector).screenshot({ path: `${OUT}${name}` });
}
const checks = await page.evaluate(() => {
  const cover = document.querySelector('#cover .device').getBoundingClientRect();
  const view = document.documentElement.clientWidth;
  const overflow = [...document.querySelectorAll('.device, .paper, .edge, .id-name')].some((el) => el.scrollWidth > el.clientWidth);
  return { cover: { width: cover.width, height: cover.height }, viewportWidth: view, horizontalOverflow: overflow, edgeCount: document.querySelectorAll('.edge').length };
});
fs.writeFileSync(`${OUT}report.json`, JSON.stringify(checks, null, 2));
console.log(JSON.stringify(checks));
await browser.close();
