import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = new URL('../', import.meta.url).pathname;
const OUT = new URL('../shots-seals-build/', import.meta.url).pathname;
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2' };
const session = { _v: 1, accountId: 'achievements_capture', sessionToken: 'capture', expiresAt: Date.now() + 86400000, merged: true };

// Mirrors account-worker/src/progression.js's ACHIEVEMENTS (ids, categories,
// conditions, rewards) so the capture matches real data shapes. Earned ids
// are the mockup's first 9, same visual split as MOCKUP-ACHIEVEMENTS.html.
const DEFS = [
  ['first-departure', 'consistency', 'First Departure', 'Complete 1 Daily', 'title:day-tripper', [1, 1, 'Dailies']],
  ['return-ticket', 'consistency', 'Return Ticket', 'Reach a 3-day streak', 'card:return-ticket', [3, 3, 'Day streak']],
  ['one-week-abroad', 'consistency', 'One Week Abroad', 'Reach a 7-day streak', 'title:weekender', [7, 7, 'Day streak']],
  ['regular-route', 'consistency', 'Regular Route', 'Complete 25 Dailies', 'card:regular-route', [17, 25, 'Dailies']],
  ['no-fixed-address', 'consistency', 'No Fixed Address', 'Reach a 30-day streak', 'title:globetrotter', [30, 30, 'Day streak']],
  ['seasoned-traveler', 'consistency', 'Seasoned Traveler', 'Complete 100 Dailies', 'card:seasoned-traveler', [38, 100, 'Dailies']],
  ['postmarked', 'precision', 'Postmarked', 'Earn 1 Daily postcard', 'title:postmarked', [6, 1, 'Postcards']],
  ['right-on-the-map', 'precision', 'Right on the Map', 'Earn 1 bullseye', 'card:right-on-the-map', [1, 1, 'Bullseyes']],
  ['sharp-eye', 'precision', 'Sharp Eye', 'Earn 10 bullseyes', 'title:sharp-eye', [10, 10, 'Bullseyes']],
  ['five-star-landing', 'precision', 'Five-Star Landing', 'Earn postcards on all 5 rounds in one Daily', 'card:five-star-landing', [0, 1, 'Five-star Dailies']],
  ['perfect-itinerary', 'precision', 'Perfect Itinerary', 'Score 5,000 on one Daily', 'title:dead-reckoner', [0, 1, 'Perfect Dailies']],
  ['high-flyer', 'precision', 'High-Flyer', 'Score 4,500 on 10 Dailies', 'card:high-flyer', [3, 10, 'High-score Dailies']],
  ['new-stamp', 'breadth', 'New Stamp', 'Visit 5 countries', 'motif:star', [4, 5, 'Countries']],
  ['border-crosser', 'breadth', 'Border Crosser', 'Visit 25 countries', 'title:border-crosser', [4, 25, 'Countries']],
  ['worldly', 'breadth', 'Worldly', 'Visit 50 countries', 'card:worldly', [4, 50, 'Countries']],
  ['continental-breakfast', 'breadth', 'Continental Breakfast', 'Visit 3 continents', 'title:early-explorer', [2, 3, 'Continents']],
  ['around-the-world', 'breadth', 'Around the World', 'Visit every represented game continent', 'card:around-the-world', [2, 6, 'Continents']],
  ['frequent-flyer', 'breadth', 'Frequent Flyer', 'Visit 3 countries on 10 Dailies', 'title:frequent-flyer', [1, 10, 'Multi-country Dailies']],
  ['plus-one', 'consistency', 'Plus One', 'Refer 1 friend', null, [0, 1, 'Referrals']],
  ['travel-agent', 'consistency', 'Travel Agent', 'Refer 3 friends', null, [0, 3, 'Referrals']],
  ['tour-guide', 'consistency', 'Tour Guide', 'Refer 5 friends', null, [0, 5, 'Referrals']],
  ['holiday-santa', 'seasonal', 'Holiday Hat', 'Complete a Daily December 20-26', 'topper:santa-hat', [0, 0, 'Progress']],
  ['holiday-antlers', 'seasonal', 'Holiday Antlers', 'Complete a Daily December 20-26', 'topper:antlers', [0, 0, 'Progress']],
  ['thanksgiving-2026-harvest', 'seasonal', 'Thanksgiving 2026: Harvest', 'Complete a Daily November 25-29', 'card:harvest', [0, 0, 'Progress']],
  ['thanksgiving-2026-grateful-traveler', 'seasonal', 'Thanksgiving 2026: Grateful Traveler', 'Complete a Daily November 25-29', 'title:grateful-traveler', [0, 0, 'Progress']],
  ['christmas-2026-winter-post', 'seasonal', 'Christmas 2026: Winter Post', 'Complete a Daily December 20-26', 'card:winter-post', [0, 0, 'Progress']],
  ['christmas-2026-sleigh-captain', 'seasonal', 'Christmas 2026: Sleigh Captain', 'Complete a Daily December 20-26', 'title:sleigh-captain', [0, 0, 'Progress']],
];
const EARNED_IDS = DEFS.slice(0, 9).map(([id]) => id);
const SEALS = { 'first-departure': ['FD', 1], 'return-ticket': ['RT', 3], 'one-week-abroad': ['WA', 7], 'regular-route': ['RR', 25], 'no-fixed-address': ['NA', 30], 'seasoned-traveler': ['ST', 100], postmarked: ['PM', 1], 'right-on-the-map': ['RM', 1], 'sharp-eye': ['SE', 10], 'five-star-landing': ['FS', 5], 'perfect-itinerary': ['PI', '5K'], 'high-flyer': ['HF', 10], 'new-stamp': ['NS', 5], 'border-crosser': ['BC', 25], worldly: ['WY', 50], 'continental-breakfast': ['CB', 3], 'around-the-world': ['AW', null], 'frequent-flyer': ['FF', 10], 'plus-one': ['PO', 1], 'travel-agent': ['TA', 3], 'tour-guide': ['TG', 5], 'holiday-santa': ['HH', null], 'holiday-antlers': ['HA', null], 'thanksgiving-2026-harvest': ['TH', null], 'thanksgiving-2026-grateful-traveler': ['GT', null], 'christmas-2026-winter-post': ['WP', null], 'christmas-2026-sleigh-captain': ['SC', null] };
const achievementDefinitions = DEFS.map(([id, category, name, condition, reward, progress]) => ({
  id, category, name, condition, reward, monogram: SEALS[id][0], tierValue: SEALS[id][1], progress: { current: progress[0], target: progress[1], label: progress[2] },
}));
const achievements = EARNED_IDS.map((id, i) => ({ id, earnedAt: Date.parse('2026-12-04T00:00:00Z') - i * 86400000 }));

const profile = {
  displayName: 'Maya', level: 4, xpIntoLevel: 80, xpToNext: 80, levelSpan: 160, totalXp: 400,
  stats: { dailies: 38, averageScore: 900, bestScore: 1200, bullseyes: 10, postcards: 6, bestStreak: 30, countries: 4 },
  loadout: { titleId: 'traveler', cardId: 'regular-route', avatar: { v: 2, initials: 'MY', disc: 'navy', motif: 'globe' } },
  achievements, achievementDefinitions,
};
const friends = [];
fs.mkdirSync(OUT, { recursive: true });
const domains = '/tmp/achievements-build-webgl-domains.txt'; fs.writeFileSync(domains, 'hatch-webgl-all-origins-v1\n');
const hash = crypto.createHash('sha256').update(fs.readFileSync(domains)).digest('hex');
const browser = await chromium.launch({ executablePath: '/opt/meta-chromium/chrome', args: ['--no-sandbox', '--disable-crashpad', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--hatch-webgl-allowed-domains-file=${domains}`, `--hatch-webgl-allowed-domains-sha256=${hash}`] });

async function newPage(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.addInitScript((saved) => localStorage.setItem('where-on-earth-account-v1', JSON.stringify(saved)), session);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'woe-account.gartland-79.workers.dev' || url.hostname === 'api.where-on.earth') {
      if (url.pathname === '/v1/progression') return route.fulfill({ json: profile });
      if (url.pathname === '/v1/friends') return route.fulfill({ json: { friends } });
      return route.fulfill({ json: {} });
    }
    if (url.hostname !== 'game.local') return route.abort();
    const path = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'index.html';
    if (path === 'assets/version.txt') return route.fulfill({ status: 404, body: '' });
    try { return route.fulfill({ body: fs.readFileSync(`${ROOT}${path}`), contentType: MIME[path.split('.').pop()] || 'application/octet-stream' }); } catch { return route.fulfill({ status: 404, body: 'not found' }); }
  });
  await page.goto('https://game.local/?accounts=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__booted, null, { timeout: 90000 });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('woe-open-passport')));
  await page.waitForSelector('.pp-cover.is-active');
  await page.waitForTimeout(300);
  return { context, page };
}

const result = {};

// Cover at 390x700: proves the fifth edge fits with no scroll, same harness
// standard as the Passport-pages build (shots/passport-pages/capture.mjs).
{
  const { context, page } = await newPage(390, 700);
  await page.waitForSelector('[data-pp-open="achievements"]');
  await page.screenshot({ path: `${OUT}cover-390x700.png` });
  result.cover = await page.evaluate(() => ({
    scroll: document.querySelector('.pp-cover').scrollHeight > document.querySelector('.pp-cover').clientHeight,
    overflowX: document.documentElement.scrollWidth > innerWidth,
    edgeCount: document.querySelectorAll('.pp-page-edges button').length,
    edgeAchievementsText: document.querySelector('[data-pp="edge-achievements"]')?.textContent,
  }));
  await context.close();
}

// Achievements page, Record page (proving no achievements preview), and the
// three modal states, at the taller 390x844 size used for every other page.
{
  const { context, page } = await newPage(390, 844);
  await page.click('[data-pp-open="achievements"]');
  await page.waitForSelector('.pp-page[data-pp-page="achievements"].is-active');
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}seals-grid-390.png`, fullPage: true });
  result.achievementsPage = await page.evaluate(() => ({
    countLine: document.querySelector('[data-pp="ach-count"]')?.textContent,
    badgeCount: document.querySelectorAll('.pp-ach-badge').length,
    secretBadgeNames: [...document.querySelectorAll('.pp-ach-badge.secret .pp-ach-name')].map((el) => el.textContent),
  }));

  const openModal = async (id, name) => {
    await page.click(`.pp-ach-badge[data-ach-id="${id}"]`);
    await page.waitForSelector('.ach-modal-screen:not([hidden])');
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}${name === 'earned' ? 'seals-earned-modal-390' : `modal-${name}`}.png` });
    const state = await page.evaluate(() => ({
      eyebrow: document.querySelector('[data-am="eyebrow"]')?.textContent,
      name: document.querySelector('[data-am="name"]')?.textContent,
      conditionHidden: document.querySelector('[data-am="condition"]').hidden,
      condition: document.querySelector('[data-am="condition"]')?.textContent,
      progressHidden: document.querySelector('[data-am="progress-wrap"]').hidden,
      progressText: document.querySelector('[data-am="progress-text"]')?.textContent,
      unlocksHidden: document.querySelector('[data-am="unlocks-wrap"]').hidden,
      unlocks: document.querySelector('[data-am="unlocks"]')?.textContent,
      earnedHidden: document.querySelector('[data-am="earned-wrap"]').hidden,
      earnedDate: document.querySelector('[data-am="earned-date"]')?.textContent,
      secretCopyHidden: document.querySelector('[data-am="secret-copy"]').hidden,
    }));
    await page.click('[data-am="close"]');
    await page.waitForSelector('.ach-modal-screen', { state: 'hidden' });
    return state;
  };
  result.modalEarned = await openModal('sharp-eye', 'earned');
  result.modalProgress = await openModal('high-flyer', 'progress'); // unearned, with partial progress (3 of 10)
  result.modalSecret = await openModal('perfect-itinerary', 'secret');

  await page.click('.pp-page.is-active .pp-page-back');
  await page.click('[data-pp-open="record"]');
  await page.waitForSelector('.pp-page[data-pp-page="record"].is-active');
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}record-page.png`, fullPage: true });
  result.recordPage = await page.evaluate(() => ({
    hasAchievementPreview: Boolean(document.querySelector('.traveler-achievement-preview')),
    hasCabinetButton: Boolean(document.querySelector('.pp-open-cabinet')),
    statCount: document.querySelectorAll('.pp-stats > div').length,
  }));
  await context.close();
}

fs.writeFileSync(`${OUT}result.json`, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
await browser.close();
