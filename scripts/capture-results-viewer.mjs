#!/usr/bin/env node
// Capture harness for BRIEF-RESULTS-VIEWER-OPUS.md. Seeds a signed-in device
// whose completed Daily Sketch lives only on the (mocked) server, in the
// production row shape, plus one friend who played the same day. Drives the
// real app at 390x844: Daily hub Review -> results -> round viewer -> friend
// chip -> back -> Passport Sketch gallery, and counts every API POST.
// A second pass repeats the viewer for a signed-out, local-only session.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'shots-results-viewer');
mkdirSync(out, { recursive: true });
const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };
const targets = JSON.parse(readFileSync(resolve(root, 'assets/draw-targets.json'), 'utf8')).targets;
const byName = (name) => targets.find((target) => target.name === name);

// A realistic stored drawing: the target's own silhouette, decimated to the
// handful of points a finger traces, scaled, shifted, and wobbled, rounded
// to 0.01 degrees exactly as normalizeDrawing stores it, and closed.
function sketch(target, { scale = 1, dLng = 0, dLat = 0, wobble = 0.04, step = 8 } = {}) {
  const ring = target.silhouette.filter((_, index) => index % step === 0);
  const cx = ring.reduce((sum, [lng]) => sum + lng, 0) / ring.length;
  const cy = ring.reduce((sum, [, lat]) => sum + lat, 0) / ring.length;
  const points = ring.map(([lng, lat], index) => {
    const jitter = 1 + wobble * Math.sin(index * 1.7);
    return [cx + dLng + (lng - cx) * scale * jitter, cy + dLat + (lat - cy) * scale * jitter].map((value) => Math.round(value * 100) / 100);
  });
  return [...points, points[0]];
}

const plan = [
  { name: 'Italy', own: { scale: 1.08, dLng: 0.6, dLat: -0.3 }, scores: [372, 301, 231], friend: { scale: 0.9, dLng: -0.8, dLat: 0.5, wobble: 0.08 }, friendScores: [355, 280, 214] },
  { name: 'Japan', own: { scale: 1.1, dLng: -110, dLat: -50 }, scores: [0, 255, 220], friend: { scale: 1.2, dLng: 1.5, dLat: -1 }, friendScores: [330, 262, 190] },
  { name: 'Madagascar', own: { scale: 0.85, dLng: 1.2, dLat: 0.8 }, scores: [340, 288, 205], friend: { scale: 1.1, dLng: 0.4 }, friendScores: [380, 300, 225] },
  { name: 'Iceland', own: { scale: 1.3, dLng: -1, dLat: 0.6 }, scores: [355, 262, 150], friend: { scale: 1, dLng: 2.5, dLat: -1.5 }, friendScores: [300, 270, 240] },
  { name: 'Peru', own: { scale: 0.95, dLng: 2, dLat: 1.5 }, scores: [320, 276, 233], friend: { scale: 1.25, dLng: -1 }, friendScores: [340, 250, 170] },
];
const round = (slot, points, [location, shape, size]) => ({ slot, points, location, shape, size, total: location + shape + size });
const ownRounds = plan.map((item, slot) => round(slot, sketch(byName(item.name), item.own), item.scores));
const friendRounds = plan.map((item, slot) => round(slot, sketch(byName(item.name), item.friend), item.friendScores));
const ownTotal = ownRounds.reduce((sum, item) => sum + item.total, 0);
const friendTotal = friendRounds.reduce((sum, item) => sum + item.total, 0);

const domainsFile = resolve(out, '.webgl-domains.txt');
writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = createHash('sha256').update(readFileSync(domainsFile)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', headless: true, args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`] });

const posts = [];
const gets = [];
let serverRow = null;

async function openPage({ signedIn }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.log('[pageerror]', err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') console.log('[console.error]', msg.text()); });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'api.where-on.earth') {
      if (request.method() !== 'GET') { posts.push(`${request.method()} ${url.pathname}`); return route.fulfill({ json: { session: serverRow } }); }
      gets.push(url.pathname);
      if (!signedIn) return route.fulfill({ status: 401, json: { code: 'UNAUTHENTICATED' } });
      if (url.pathname === '/v1/daily/flagship') return route.fulfill({ json: { flagship: 'pin' } });
      if (url.pathname === '/v1/daily/draw/session') return route.fulfill({ json: { session: serverRow } });
      if (url.pathname === '/v1/daily/draw/sessions') return route.fulfill({ json: { sessions: [serverRow] } });
      if (url.pathname === '/v1/daily/draw/friends') {
        return route.fulfill({ json: { date: serverRow.date, friends: [{
          friendId: 'friend-maya', displayName: 'Maya', seal: { disc: 'ocean', initials: 'M' }, played: true,
          completedAt: Date.now() - 3600000, total: friendTotal, rounds: friendRounds.map(({ slot, total }) => ({ slot, total })),
        }] } });
      }
      if (url.pathname === '/v1/daily/draw/friend-round') {
        const slot = Number(url.searchParams.get('slot'));
        return route.fulfill({ json: { date: serverRow.date, friendId: 'friend-maya', slot, round: friendRounds[slot], total: friendTotal, completedAt: Date.now() - 3600000 } });
      }
      return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
    }
    if (url.hostname !== 'game.local') return route.abort();
    const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
    if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
    try { return route.fulfill({ body: readFileSync(resolve(root, path)), contentType: mime[path.split('.').pop()] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });
  await page.goto('https://game.local/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__booted, null, { timeout: 180000 });
  return page;
}

const pathD = (page) => page.evaluate(() => document.getElementById('draw-path')?.getAttribute('d') || '');
const shot = (page, name) => page.screenshot({ path: resolve(out, `${name}-390x844.png`) });

async function openReview(page) {
  await page.click('#play-button');
  await page.waitForSelector('.daily-hub-card.sketch .daily-hub-action');
  console.log('Sketch card action:', (await page.textContent('.daily-hub-card.sketch .daily-hub-action')).trim());
  await page.click('.daily-hub-card.sketch .daily-hub-action');
  await page.waitForFunction(() => document.getElementById('draw-results')?.hidden === false, null, { timeout: 20000 });
  await page.waitForTimeout(800);
}

// Swiftshader WebGL renders only a few frames a second, so wall-clock sleeps
// capture mid-flight. Wait in app frames: until the camera has reached the
// reveal view, then a further second of app time for the outline fade.
const appClock = (page) => page.evaluate(async () => {
  const { state } = await import('/src/core/state.js');
  const view = state.revealView;
  const yawOff = view ? Math.abs(Math.atan2(Math.sin(state.yaw - view.yaw), Math.cos(state.yaw - view.yaw))) : 0;
  return { elapsed: state.elapsed, arrived: !view || (yawOff < 0.01 && Math.abs(state.pitch - view.pitch) < 0.01 && Math.abs(state.dist - state.targetDist) < 0.02) };
});

// Resolves inside the page once the app clock has advanced (waitForFunction
// would treat an async predicate's promise as already truthy).
async function waitAppSeconds(page, seconds) {
  await page.evaluate(async (seconds) => {
    const { state } = await import('/src/core/state.js');
    const start = state.elapsed;
    await new Promise((resolve) => { const tick = () => (state.elapsed - start >= seconds ? resolve() : setTimeout(tick, 50)); tick(); });
  }, seconds);
}

async function settle(page) {
  const started = Date.now();
  while (Date.now() - started < 120000 && !(await appClock(page)).arrived) await page.waitForTimeout(250);
  const arrived = (await appClock(page)).arrived;
  await waitAppSeconds(page, 1.2);
  return { arrived, settledAfterMs: Date.now() - started };
}

async function openRow(page, slot) {
  await page.click(`.draw-result-round[data-slot="${slot}"]`);
  await page.waitForFunction(() => document.getElementById('draw-reveal')?.hidden === false, null, { timeout: 10000 });
  const settled = await settle(page);
  const where = await page.evaluate(async (targetId) => {
    const { state } = await import('/src/core/state.js');
    const { projectToScreen } = await import('/src/globe/scene.js');
    const { vectorToLonLat, lonLatToGlobeVector } = await import('/src/game/draw-geometry.js');
    const THREE = await import('three');
    const pool = await fetch('assets/draw-targets.json').then((response) => response.json());
    const target = pool.targets.find((item) => item.id === targetId);
    const local = lonLatToGlobeVector(vectorToLonLat(target.centroid));
    const point = projectToScreen(local?.isVector3 ? local : new THREE.Vector3().fromArray(local), new THREE.Vector3());
    return { mode: state.gameMode, revealView: state.revealView, yaw: state.yaw, targetDist: state.targetDist, truthCentroidOnScreen: [Math.round(point.x), Math.round(point.y)] };
  }, serverRow.targetIds[slot]);
  console.log(`Viewer slot ${slot} camera settled:`, JSON.stringify(settled), JSON.stringify(where));
}

// --- Signed-in, server-only completed day, one friend -------------------
const page = await openPage({ signedIn: true });
const seeded = await page.evaluate(async ({ ids, rounds, total }) => {
  const { localDateKey } = await import('/src/core/format.js');
  localStorage.setItem('where-on-earth-account-v1', JSON.stringify({ _v: 1, sessionToken: 'viewer-token', expiresAt: Date.now() + 86400000, accountId: 'viewer-player' }));
  return { date: localDateKey(), seedVersion: 1, targetIds: ids, rounds, total, startedAt: Date.now() - 900000, completedAt: Date.now() - 600000 };
}, { ids: plan.map((item) => byName(item.name).id), rounds: ownRounds, total: ownTotal });
serverRow = seeded;
console.log(`Seeded ${seeded.date}: ${plan.map((item, slot) => `${item.name} ${ownRounds[slot].total}`).join(', ')} = ${ownTotal}; friend Maya ${friendTotal}`);

await openReview(page);
const rows = await page.$$eval('#draw-result-list .draw-result-round', (buttons) => buttons.map((button) => `${button.dataset.slot}:${button.textContent}`));
console.log('Tappable result rows:', rows);
await shot(page, '01-results-tappable');

await openRow(page, 0);
const ownD = await pathD(page);
const viewer = await page.evaluate(() => ({
  name: document.getElementById('draw-reveal-name').textContent,
  score: document.getElementById('draw-reveal-score').textContent,
  components: [...document.querySelectorAll('#draw-components li')].map((li) => li.textContent),
  back: document.getElementById('draw-next').textContent,
  chips: [...document.querySelectorAll('#draw-reveal-friends .draw-friend-chip')].map((chip) => chip.textContent),
  controlsHidden: document.getElementById('draw-controls').hidden,
}));
console.log('Viewer (own drawing):', JSON.stringify(viewer), 'path points:', ownD.split('L').length);
await shot(page, '02-viewer-own-drawing');

await page.click('#draw-reveal-friends .draw-friend-chip:nth-child(2)');
await settle(page);
const friendD = await pathD(page);
// Nudge the camera: a stored path that is re-projected every frame moves
// with the globe; the old one-shot projection stayed stuck on screen.
// revealView is cleared so the damper does not pull the camera straight back.
const savedView = await page.evaluate(async () => { const { state } = await import('/src/core/state.js'); const view = state.revealView; state.revealView = null; state.yaw += 0.05; return view; });
await waitAppSeconds(page, 0.15);
const friendNudged = await pathD(page);
await page.evaluate(async (view) => { const { state } = await import('/src/core/state.js'); state.revealView = view; }, savedView);
await settle(page);
const friendView = await page.evaluate(() => ({
  score: document.getElementById('draw-reveal-score').textContent,
  selected: document.querySelector('#draw-reveal-friends .draw-friend-chip.is-selected')?.textContent,
}));
console.log('Friend chip:', JSON.stringify(friendView), 'path differs from own:', friendD !== ownD, '| path follows a camera nudge:', friendNudged !== friendD, '| path not reverted to own:', (await pathD(page)) !== ownD);
await shot(page, '03-viewer-friend-swapped');

await page.click('#draw-reveal-friends .draw-friend-chip:nth-child(1)');
await settle(page);
console.log('Own chip again restores own score:', await page.textContent('#draw-reveal-score'));

await page.click('#draw-next');
await page.waitForTimeout(800);
const back = await page.evaluate(() => ({
  resultsVisible: document.getElementById('draw-results').hidden === false,
  revealHidden: document.getElementById('draw-reveal').hidden,
  drawUiHidden: document.getElementById('draw-ui').hidden,
  pathEmpty: !document.getElementById('draw-path').getAttribute('d'),
  score: document.getElementById('draw-result-score').textContent,
  rows: document.querySelectorAll('#draw-result-list .draw-result-round').length,
}));
console.log('Back at results:', JSON.stringify(back));
await shot(page, '04-back-at-results');

// The far-miss round in the viewer: the reveal's shared framing favours the
// target when a drawing is far away (unchanged behaviour), shown for honesty.
await openRow(page, 1);
await shot(page, '06-viewer-far-miss-round');
await page.click('#draw-next');
await page.waitForTimeout(600);

// Friend totals chip on the results screen, then back to own (rows tappable again).
await page.click('#draw-result-friends .draw-friend-chip:nth-child(2)');
await page.waitForTimeout(600);
const friendTotals = await page.evaluate(() => ({ score: document.getElementById('draw-result-score').textContent, rows: [...document.querySelectorAll('#draw-result-list li')].map((li) => li.textContent), tappable: document.querySelectorAll('#draw-result-list .draw-result-round').length }));
console.log('Results friend totals chip:', JSON.stringify(friendTotals));
await shot(page, '07-results-friend-totals');
await page.click('#draw-result-friends .draw-friend-chip:nth-child(1)');
await page.waitForTimeout(400);
console.log('Own totals restored, tappable rows:', await page.$$eval('#draw-result-list .draw-result-round', (buttons) => buttons.length));

// Passport Sketch gallery for the same day, reached from home as a player would.
await page.click('#draw-results .home-nav');
await page.waitForTimeout(800);
await page.evaluate(async () => { const { openPassport } = await import('/src/meta/passport.js'); openPassport(); });
await page.waitForTimeout(800);
await page.click('[data-pp-open="sketch"]');
await page.waitForSelector('.sketch-gallery-entry', { timeout: 15000 });
await page.waitForTimeout(800);
const tiles = await page.$$eval('.sketch-gallery-drawing', (svgs) => svgs.map((svg) => {
  const box = (selector) => { const el = svg.querySelector(selector); const rect = el?.getBoundingClientRect(); return rect ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'none'; };
  return { label: svg.getAttribute('aria-label'), truth: box('.sketch-gallery-truth'), ink: box('.sketch-gallery-ink'), panel: Boolean(svg.querySelector('.sketch-gallery-apart')) };
}));
console.log('Gallery tiles (rendered px):', JSON.stringify(tiles, null, 1));
await page.evaluate(() => document.querySelector('.sketch-gallery-entry')?.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(300);
await shot(page, '05-passport-gallery');
await page.locator('.sketch-gallery-entry').first().screenshot({ path: resolve(out, '05b-passport-gallery-entry-zoom.png') });

const signedInPosts = posts.length;
console.log(`\nAPI POSTs during the signed-in review flow: ${signedInPosts}${posts.length ? ` (${posts.join(', ')})` : ''}`);
console.log('API GETs:', [...new Set(gets)].join(', '));
await page.context().close();

// --- Signed-out, local-only completed day --------------------------------
const local = await openPage({ signedIn: false });
await local.evaluate((row) => {
  localStorage.setItem('where-on-earth-daily-draw-v1', JSON.stringify({ [row.date]: row }));
}, { ...seeded, completedAt: new Date().toISOString() });
await openReview(local);
await openRow(local, 2);
const localView = await local.evaluate(() => ({
  name: document.getElementById('draw-reveal-name').textContent,
  score: document.getElementById('draw-reveal-score').textContent,
  friends: document.getElementById('draw-reveal-friends').textContent,
  pathPoints: (document.getElementById('draw-path').getAttribute('d') || '').split('L').length,
}));
console.log('Signed-out local viewer:', JSON.stringify(localView));
await shot(local, '08-signed-out-viewer');
await local.click('#draw-next');
await local.waitForTimeout(500);
console.log('Signed-out back at results:', await local.evaluate(() => document.getElementById('draw-results').hidden === false));
await local.context().close();

console.log(`\nTOTAL API POSTs across both review flows: ${posts.length}`);
await browser.close();
rmSync(domainsFile, { force: true });
console.log(`Wrote screenshots to ${out}/`);
