#!/usr/bin/env node
// Capture harness for BRIEF-RESULTS-REBUILD.md. Seeds a signed-in device
// whose completed Daily Sketch lives on the (mocked) server in the
// production row shape: Sean's 2026-12-08 day (UAE, Lithuania, Lake Erie,
// Black Sea, Kola Peninsula) and Thadd's friend summary for the same date,
// dealt one slot later (Orinoco Delta first, no Kola). The row is dated
// today on the device clock so the Daily hub's Review opens it; the targets
// and pairing are the real ones, the drawings and scores are synthetic.
// Drives the real app at 390x844 and counts every non-GET API request.
//
//   node scripts/capture-results-rebuild.mjs
//
// Pass 1 (Sean + Thadd): results open on round 5, a mid round with Thadd's
// chip, the swap to Thadd's drawing in his ink (held across a camera
// nudge), back to You, All rounds sheet, a far-miss round.
// Pass 2: a synthetic 8-friend round: six chips, +N more, the sheet, a pick.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'shots-results-rebuild');
mkdirSync(out, { recursive: true });
const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' };
const targets = JSON.parse(readFileSync(resolve(root, 'assets/draw-targets.json'), 'utf8')).targets;
const byId = (id) => {
  const target = targets.find((item) => item.id === id);
  if (!target) throw new Error(`${id} is not in assets/draw-targets.json`);
  return target;
};

// A realistic stored drawing: the target's own silhouette, decimated to the
// handful of points a finger traces, scaled, shifted, and wobbled, rounded
// to 0.01 degrees exactly as normalizeDrawing stores it, and closed.
function sketch(target, { scale = 1, dLng = 0, dLat = 0, wobble = 0.04, step = 8 } = {}) {
  const ring = target.silhouette.filter((_, index) => index % Math.max(1, Math.min(step, Math.floor(target.silhouette.length / 12))) === 0);
  const cx = ring.reduce((sum, [lng]) => sum + lng, 0) / ring.length;
  const cy = ring.reduce((sum, [, lat]) => sum + lat, 0) / ring.length;
  const points = ring.map(([lng, lat], index) => {
    const jitter = 1 + wobble * Math.sin(index * 1.7);
    return [cx + dLng + (lng - cx) * scale * jitter, cy + dLat + (lat - cy) * scale * jitter].map((value) => Math.round(value * 100) / 100);
  });
  return [...points, points[0]];
}

// Stored rounds are raw 0-1000 components plus the weighted total
// (Location 40, Shape 35, Size 25), the shape stored since 2026-12-08.
const stored = (slot, points, [location, shape, size]) => ({ slot, points, location, shape, size, total: Math.round(0.40 * location + 0.35 * shape + 0.25 * size) });

const SEAN_DAY = [
  { id: 'country:United Arab Emirates', drawing: { scale: 1.1, dLng: 0.3, dLat: -0.2 }, scores: [940, 720, 810] },
  // The far miss: drawn well east of Lithuania, to show the truth framing.
  { id: 'country:Lithuania', drawing: { scale: 1.2, dLng: 38, dLat: -6 }, scores: [0, 610, 700] },
  { id: 'extent:lake-erie', drawing: { scale: 0.9, dLng: -0.4, dLat: 0.3 }, scores: [870, 610, 700] },
  { id: 'extent:black-sea', drawing: { scale: 1.05, dLng: 0.8, dLat: -0.5 }, scores: [930, 750, 820] },
  { id: 'extent:kola-peninsula', drawing: { scale: 1.15, dLng: -1, dLat: 0.4 }, scores: [600, 540, 480] },
];
const THADD_DAY = [
  { id: 'extent:orinoco-delta', drawing: { scale: 1.2 }, scores: [800, 600, 650] },
  { id: 'country:United Arab Emirates', drawing: { scale: 0.85, dLng: -0.6, dLat: 0.4, wobble: 0.1 }, scores: [880, 780, 760] },
  { id: 'country:Lithuania', drawing: { scale: 0.9, dLng: 0.5, wobble: 0.1 }, scores: [700, 560, 580] },
  { id: 'extent:lake-erie', drawing: { scale: 1, dLng: 0.2, dLat: -0.1, wobble: 0.08 }, scores: [990, 900, 930] },
  { id: 'extent:black-sea', drawing: { scale: 1.3, dLng: -1.5, dLat: 1, wobble: 0.1 }, scores: [700, 450, 470] },
];
const seanIds = SEAN_DAY.map((item) => item.id);
const seanRounds = SEAN_DAY.map((item, slot) => stored(slot, sketch(byId(item.id), item.drawing), item.scores));
const seanTotal = seanRounds.reduce((sum, item) => sum + item.total, 0);

function friendDay(friendId, displayName, initials, plan, completedAgoMs) {
  const rounds = plan.map((item, slot) => stored(slot, sketch(byId(item.id), item.drawing), item.scores));
  return {
    friendId, displayName, initials, targetIds: plan.map((item) => item.id), rounds,
    total: rounds.reduce((sum, item) => sum + item.total, 0), completedAt: Date.now() - completedAgoMs,
  };
}
const thadd = friendDay('friend-thadd', 'Thadd', 'T', THADD_DAY, 3600000);
// Pass 2: eight friends dealt Sean's own day, so all eight drew every round.
const MANY = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'].map((name, index) => friendDay(
  `friend-${name.toLowerCase()}`, name, name[0],
  SEAN_DAY.map((item, slot) => ({ id: item.id, drawing: { scale: 0.8 + index * 0.07, dLng: (index - 4) * 0.4, dLat: (slot - 2) * 0.2, wobble: 0.06 }, scores: [990 - index * 60, 900 - index * 55, 880 - index * 50] })),
  600000 * (index + 1),
));

const domainsFile = resolve(out, '.webgl-domains.txt');
writeFileSync(domainsFile, 'hatch-webgl-all-origins-v1\n');
const domainsSha256 = createHash('sha256').update(readFileSync(domainsFile)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', headless: true, args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domainsFile}`, `--hatch-webgl-allowed-domains-sha256=${domainsSha256}`] });

const posts = [];
const friendRoundRequests = [];
const failures = [];
const check = (ok, message) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`); if (!ok) failures.push(message); };

async function openPage({ friends, serverRow }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.log('[pageerror]', err.message));
  page.on('crash', () => console.log('[page crash] the renderer process died'));
  page.on('console', (msg) => { if (msg.type() === 'error') console.log('[console.error]', msg.text()); });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'api.where-on.earth') {
      if (request.method() !== 'GET') { posts.push(`${request.method()} ${url.pathname}`); return route.fulfill({ json: { session: serverRow.value } }); }
      if (url.pathname === '/v1/daily/flagship') return route.fulfill({ json: { flagship: 'pin' } });
      if (url.pathname === '/v1/daily/draw/session') return route.fulfill({ json: { session: serverRow.value } });
      if (url.pathname === '/v1/daily/draw/sessions') return route.fulfill({ json: { sessions: [serverRow.value] } });
      if (url.pathname === '/v1/daily/draw/recent-served') return route.fulfill({ json: { date: serverRow.value.date, targetIds: [] } });
      if (url.pathname === '/v1/daily/draw/friends') {
        // The worker's summary shape: each round names its own target.
        return route.fulfill({ json: { date: serverRow.value.date, friends: friends.map((day) => ({
          friendId: day.friendId, displayName: day.displayName, seal: { disc: 'ocean', initials: day.initials }, played: true,
          completedAt: day.completedAt, total: day.total,
          rounds: day.rounds.map(({ slot, total }) => ({ slot, targetId: day.targetIds[slot] ?? null, total })),
        })) } });
      }
      if (url.pathname === '/v1/daily/draw/friend-round') {
        // The worker pairs by target: the friend's slot for that target.
        const day = friends.find((item) => item.friendId === url.searchParams.get('friendId'));
        const target = url.searchParams.get('target');
        friendRoundRequests.push(`${url.searchParams.get('friendId')} slot=${url.searchParams.get('slot')} target=${target}`);
        const slot = day ? (target ? day.targetIds.indexOf(target) : Number(url.searchParams.get('slot'))) : -1;
        if (slot < 0) return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
        return route.fulfill({ json: { date: serverRow.value.date, friendId: day.friendId, slot, targetId: day.targetIds[slot], round: day.rounds[slot], total: day.total, completedAt: day.completedAt } });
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
  serverRow.value = await page.evaluate(async ({ ids, rounds, total }) => {
    const { localDateKey } = await import('/src/core/format.js');
    localStorage.setItem('where-on-earth-account-v1', JSON.stringify({ _v: 1, sessionToken: 'rebuild-token', expiresAt: Date.now() + 86400000, accountId: 'sean' }));
    localStorage.setItem('where-on-earth-streak-v1', JSON.stringify({ last: localDateKey(), count: 13 }));
    return { date: localDateKey(), seedVersion: 1, targetIds: ids, rounds, total, startedAt: Date.now() - 900000, completedAt: Date.now() - 600000 };
  }, { ids: seanIds, rounds: seanRounds, total: seanTotal });
  return page;
}

const shot = (page, name) => page.screenshot({ path: resolve(out, `${name}-390x844.png`) });
const pathD = (page) => page.evaluate(() => document.getElementById('draw-path')?.getAttribute('d') || '');
const pathInk = (page) => page.evaluate(() => getComputedStyle(document.getElementById('draw-path')).stroke);
const toRgb = (hex) => `rgb(${[1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(', ')})`;

// Swiftshader WebGL renders only a few frames a second, so wall-clock sleeps
// capture mid-flight. Wait in app frames: until the camera has reached the
// reveal view, then a further second of app time for the outline fade.
const appClock = (page) => page.evaluate(async () => {
  const { state } = await import('/src/core/state.js');
  const view = state.revealView;
  const yawOff = view ? Math.abs(Math.atan2(Math.sin(state.yaw - view.yaw), Math.cos(state.yaw - view.yaw))) : 0;
  return { elapsed: state.elapsed, arrived: !view || (yawOff < 0.01 && Math.abs(state.pitch - view.pitch) < 0.01 && Math.abs(state.dist - state.targetDist) < 0.02) };
});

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
  await waitAppSeconds(page, 1.2);
  return (await appClock(page)).arrived;
}

async function openReview(page) {
  await page.click('#play-button');
  await page.waitForSelector('.daily-hub-card.sketch .daily-hub-action');
  console.log('Sketch card action:', (await page.textContent('.daily-hub-card.sketch .daily-hub-action')).trim());
  await page.click('.daily-hub-card.sketch .daily-hub-action');
  await page.waitForFunction(() => document.getElementById('draw-results')?.hidden === false, null, { timeout: 20000 });
  // Friends arrive after the screen paints; wait for the strip either way.
  await page.waitForSelector('#draw-result-round-friends .draw-friends', { timeout: 20000 });
  return settle(page);
}

const screenState = (page) => page.evaluate(() => ({
  eyebrow: document.getElementById('draw-result-label').textContent,
  total: document.getElementById('draw-result-score').textContent,
  streak: document.getElementById('draw-result-best').textContent,
  selectedPill: document.querySelector('#draw-result-rounds .review-pill.is-on')?.dataset.slot,
  pills: [...document.querySelectorAll('#draw-result-rounds .review-pill')].map((pill) => pill.textContent),
  name: document.getElementById('draw-result-name').textContent,
  who: `${document.getElementById('draw-result-who-name').textContent} ${document.getElementById('draw-result-who-score').textContent}`,
  components: [...document.querySelectorAll('#draw-result-components li')].map((li) => li.textContent),
  chips: [...document.querySelectorAll('#draw-result-round-friends .draw-friend-chip')].map((chip) => chip.textContent),
  empty: document.querySelector('#draw-result-round-friends .draw-friends-empty')?.textContent || null,
  cardHeight: Math.round(document.querySelector('.draw-result-card').getBoundingClientRect().height),
  drawUiHeaderHidden: getComputedStyle(document.querySelector('#draw-ui .draw-header')).display === 'none',
}));

async function pickRound(page, slot) {
  await page.click(`#draw-result-rounds .review-pill[data-slot="${slot}"]`);
  await page.waitForFunction((slot) => document.querySelector('#draw-result-rounds .review-pill.is-on')?.dataset.slot === String(slot), slot);
  await page.waitForSelector('#draw-result-round-friends .draw-friends', { timeout: 20000 });
  return settle(page);
}

// --- Pass 1: Sean's day with Thadd ------------------------------------------
console.log(`Seeded Sean's day: ${SEAN_DAY.map((item, slot) => `${byId(item.id).name} ${seanRounds[slot].total}`).join(', ')} = ${seanTotal}`);
console.log(`Thadd's day: ${THADD_DAY.map((item, slot) => `${byId(item.id).name} ${thadd.rounds[slot].total}`).join(', ')} = ${thadd.total}`);
const page = await openPage({ friends: [thadd], serverRow: {} });
const arrived = await openReview(page);
const opened = await screenState(page);
console.log('Results opened:', JSON.stringify(opened));
check(arrived, 'camera arrived at the round 5 frame');
check(opened.selectedPill === '4', 'results open on round 5, the last round played');
check(opened.name === 'Kola Peninsula', 'card names Kola Peninsula');
check(opened.chips.length === 0 && opened.empty === 'No friends have played this round yet', 'Kola: no Thadd chip, the quiet empty line');
check(opened.drawUiHeaderHidden, 'the round header is hidden under the results header');
await shot(page, '01-results-open-round5');

const cardHeights = new Set([opened.cardHeight]);
for (const slot of [0, 1, 2, 3]) {
  await pickRound(page, slot);
  const state = await screenState(page);
  cardHeights.add(state.cardHeight);
  check(state.chips.some((chip) => chip.includes('Thadd')), `${state.name}: Thadd chip present (${state.chips.join(' | ')})`);
}
check(cardHeights.size === 1, `card keeps one fixed height across rounds (${[...cardHeights].join(', ')} px)`);

// Far miss: Lithuania drawn far east; the frame keeps the truth readable.
await pickRound(page, 1);
await shot(page, '06-far-miss-round2');

// Mid round with Thadd's chip: Lake Erie, round 3.
await pickRound(page, 2);
const erie = await screenState(page);
console.log('Lake Erie (own):', JSON.stringify(erie));
const ownD = await pathD(page);
const ownInk = await pathInk(page);
await shot(page, '02-mid-round-thadd-chip');

// The swap: Thadd's drawing in his chip ink, his scores on the card.
const thaddChip = page.locator('#draw-result-round-friends .draw-friend-chip', { hasText: 'Thadd' });
const thaddInkHex = ((await thaddChip.getAttribute('style')) || '').replace('--ink:', '').trim();
await thaddChip.click();
await page.waitForFunction(() => document.getElementById('draw-result-who-name').textContent === 'Thadd', null, { timeout: 20000 });
await settle(page);
const swapped = await screenState(page);
const thaddD = await pathD(page);
const thaddInk = await pathInk(page);
console.log('Thadd swapped in:', JSON.stringify(swapped), 'ink', thaddInk);
check(swapped.who === `Thadd ${thadd.rounds[3].total}`, `card shows Thadd's Lake Erie total (${swapped.who})`);
check(thaddD && thaddD !== ownD, "the globe shows Thadd's drawing, not Sean's");
check(thaddInkHex && thaddInk === toRgb(thaddInkHex) && thaddInk !== ownInk, `Thadd's drawing is in his chip ink (${thaddInkHex}), not Sean's (${ownInk})`);
// Hold across frames and a camera move: nudge the yaw; the path follows the
// globe and never reverts to Sean's drawing or ink.
const savedView = await page.evaluate(async () => { const { state } = await import('/src/core/state.js'); const view = state.revealView; state.revealView = null; state.yaw += 0.05; return view; });
await waitAppSeconds(page, 0.3);
const nudgedD = await pathD(page);
check(nudgedD !== thaddD && nudgedD !== ownD && (await pathInk(page)) === thaddInk, "Thadd's drawing follows a camera nudge and holds his ink");
await page.evaluate(async (view) => { const { state } = await import('/src/core/state.js'); state.revealView = view; }, savedView);
await settle(page);
check((await pathD(page)) !== ownD, 'after the camera settles, the drawing is still Thadd’s');
await shot(page, '03-friend-swap-thadd');

await page.locator('#draw-result-round-friends .draw-friend-chip', { hasText: 'You' }).click();
await settle(page);
const back = await screenState(page);
check(back.who === `You ${seanRounds[2].total}` && (await pathInk(page)) === ownInk, `You restores Sean's drawing, ink, and total (${back.who})`);

// All rounds sheet over the same screen; closing returns to round 3.
await page.click('#draw-all-rounds');
await page.waitForFunction(() => document.getElementById('draw-rounds-sheet').hidden === false);
await page.waitForTimeout(400);
const sheet = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('#draw-result-list li')].map((li) => li.textContent),
  total: document.getElementById('draw-rounds-total').textContent,
  friendChips: [...document.querySelectorAll('#draw-result-friends .draw-friend-chip')].map((chip) => chip.textContent),
}));
console.log('All rounds sheet:', JSON.stringify(sheet));
check(sheet.rows.length === 5, 'All rounds lists five rounds');
await shot(page, '05-all-rounds-sheet');
await page.click('#draw-rounds-sheet .draw-sheet-close');
await page.waitForFunction(() => document.getElementById('draw-rounds-sheet').hidden === true);
check((await screenState(page)).selectedPill === '2', 'closing All rounds returns to the same round');
console.log('Friend-round requests:', friendRoundRequests.join(' ; '));
check(friendRoundRequests.every((line) => line.includes('target=')), 'every friend-round fetch names the target');
await page.context().close();

// --- Pass 2: a synthetic 8-friend round -------------------------------------
const many = await openPage({ friends: MANY, serverRow: {} });
await openReview(many);
await pickRound(many, 0);
const crowd = await screenState(many);
console.log('8-friend round:', JSON.stringify(crowd.chips));
check(crowd.chips.length === 7 && crowd.chips.at(-1) === '+3 more', 'six chips inline plus +3 more');
await many.click('#draw-result-round-friends .draw-friend-more');
await many.waitForSelector('#draw-results .draw-sheet-layer .draw-sheet-row');
const everyone = await many.$$eval('#draw-results .draw-sheet-layer .draw-sheet-row', (rows) => rows.map((row) => row.textContent));
console.log('+N sheet rows:', JSON.stringify(everyone));
check(everyone.length === 9, 'the sheet lists all nine people who drew the round');
await shot(many, '04-more-sheet-8-friends');
const before = friendRoundRequests.length;
await many.locator('#draw-results .draw-sheet-layer .draw-sheet-row', { hasText: 'Hal' }).click();
await many.waitForFunction(() => document.getElementById('draw-result-who-name').textContent === 'Hal', null, { timeout: 20000 });
await settle(many);
check(!(await many.$('#draw-results .draw-sheet-layer')), 'picking from the sheet closes it');
check(friendRoundRequests.length === before + 1, 'the pick fetched only that friend’s round');
await shot(many, '04b-more-sheet-picked-hal');
await many.context().close();

console.log(`\nAPI POSTs across every review interaction: ${posts.length}${posts.length ? ` (${posts.join(', ')})` : ''}`);
check(posts.length === 0, 'zero session POSTs');
await browser.close();
rmSync(domainsFile, { force: true });
console.log(`\n${failures.length ? `${failures.length} check(s) FAILED:\n- ${failures.join('\n- ')}` : 'All checks passed.'}`);
console.log(`Wrote screenshots to ${out}/`);
process.exitCode = failures.length ? 1 : 0;
