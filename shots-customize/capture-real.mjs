import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const domains = '/tmp/customize-webgl-domains.txt';
fs.writeFileSync(domains, 'hatch-webgl-all-origins-v1\n');
const hash = crypto.createHash('sha256').update(fs.readFileSync(domains)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domains}`, `--hatch-webgl-allowed-domains-sha256=${hash}`] });
const mockup = pathToFileURL(resolve(here, '../MOCKUP-CUSTOMIZE.html')).href;
for (const concept of ['a', 'b']) {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2 });
  await page.goto(`${mockup}?concept=${concept}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(here, `banner-${concept}.png`) });
  await page.close();
  console.log('captured', concept);
}
await browser.close();
