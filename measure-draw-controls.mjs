import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = '/home/hatch/workspace/map-game/woe-draw-startstate-build/';
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2' };
const domainsFile = '/tmp/woe-measure-webgl-domains.txt';
fs.writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = crypto.createHash('sha256').update(fs.readFileSync(domainsFile)).digest('hex');

const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`],
});

for (const width of [390, 360]) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'game.local') return route.abort();
    const path = url.pathname.replace(/^\//, '') || 'index.html';
    try { return route.fulfill({ body: fs.readFileSync(ROOT + path), contentType: MIME[path.split('.').pop()] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });
  await page.goto('https://game.local/', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const result = await page.evaluate((w) => {
    const controls = document.getElementById('draw-controls');
    let node = controls;
    while (node && node !== document.body) {
      if (node.hidden) node.hidden = false;
      if (getComputedStyle(node).display === 'none') node.style.display = 'block';
      node = node.parentElement;
    }
    const move = document.getElementById('draw-move');
    move.textContent = 'Draw';
    const row = controls.querySelector('.draw-controls__row');
    const out = { viewport: w, row: {}, buttons: [] };
    const rr = row.getBoundingClientRect();
    out.row = { left: rr.left, right: rr.right, width: rr.width };
    for (const b of row.querySelectorAll('button')) {
      const r = b.getBoundingClientRect();
      out.buttons.push({ id: b.id || b.className, text: b.textContent.trim(), left: r.left, right: r.right, width: Math.round(r.width) });
    }
    out.overflow = out.buttons.some((b) => b.left < 0 || b.right > w);
    out.textClip = [...row.querySelectorAll('button')].map((b) => ({ id: b.id, clip: b.scrollWidth > b.clientWidth + 1 }));
    return out;
  }, width);
  console.log(JSON.stringify(result, null, 1));
  await page.close();
}
await browser.close();
