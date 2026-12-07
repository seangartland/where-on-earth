import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const root = new URL('../', import.meta.url).pathname;
const out = new URL('./', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const domains = '/tmp/achievements-mockup-webgl-domains.txt';
fs.writeFileSync(domains, 'hatch-webgl-all-origins-v1\n');
const hash = crypto.createHash('sha256').update(fs.readFileSync(domains)).digest('hex');
const browser = await chromium.launch({ executablePath: '/home/hatch/workspace/.pw-setup/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domains}`, `--hatch-webgl-allowed-domains-sha256=${hash}`] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.setContent(fs.readFileSync(`${root}MOCKUP-ACHIEVEMENTS.html`, 'utf8'), { waitUntil: 'load' });
const sections = [['page', '.passport'], ['modal-earned', '.modal-stage:nth-of-type(2)'], ['modal-progress', '.modal-stage:nth-of-type(3)'], ['modal-secret', '.modal-stage:nth-of-type(4)']];
const results = {};
for (const [name, selector] of sections) { const locator = page.locator(selector); await locator.screenshot({ path: `${out}${name}.png` }); results[name] = await locator.boundingBox(); }
await page.screenshot({ path: `${out}all-sections.png`, fullPage: true });
results.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
fs.writeFileSync(`${out}capture-results.json`, `${JSON.stringify(results, null, 2)}\n`);
console.log(JSON.stringify(results));
await browser.close();
