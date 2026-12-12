#!/usr/bin/env node
// Measures the Sketch results globe strip from real layout (BRIEF-ALL-SKETCHES-2
// section 7): the page's own index.html and CSS at 390x844, scripts removed
// (no WebGL, so it runs light), the results screen filled with the markup each
// version renders, then rects read in headless Chromium.
//
//   node scripts/measure-results-strip.mjs <repo-dir> <before|after>
//
// Prints JSON: header, pills and card rects, the visible strip (lowest top
// chrome bottom to card top), and the camera strip each version frames with.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '/home/hatch/workspace/.pw-setup/node_modules/playwright/index.mjs';

const [repo, version] = process.argv.slice(2);
if (!repo || !['before', 'after'].includes(version)) throw new Error('usage: measure-results-strip.mjs <repo-dir> <before|after>');
const root = resolve(repo);
const html = readFileSync(resolve(root, 'index.html'), 'utf8')
  .replace(/<script\b[\s\S]*?<\/script>/g, '')
  .replace('<head>', `<head><base href="file://${root}/">`);
const page = resolve(root, `.measure-strip-${process.pid}.html`);
writeFileSync(page, html);

// The same day on both versions: a five-round Daily, round 3 selected,
// three friends on the round, XP awarded, a streak.
const scores = [905, 812, 744, 690, 1074];
const fill = {
  before: {
    head: { label: 'Daily Draw · Dec 10', total: '4,225' },
    pills: scores.map((score, slot) => `<button type="button" class="review-pill${slot === 2 ? ' is-on' : ''}">${slot + 1}<b>${score}</b></button>`).join(''),
    components: '<li><span>Location</span><strong>998</strong><small>12 km off center</small></li><li><span>Shape</span><strong>812</strong><small>81% similarity</small></li><li><span>Size</span><strong>836</strong><small>9% larger</small></li>',
    friendsTitle: true,
  },
  after: {
    pills: scores.map((score, slot) => `<button type="button" class="review-pill${slot === 2 ? ' is-on' : ''}">${score}</button>`).join(''),
    components: '<li>Location 998 · Shape 812 · Size 836</li>',
    friendsTitle: false,
  },
}[version];

// The installed Chromium (the pinned headless shell may be absent).
const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome', args: ['--disable-gpu'] }).catch((error) => { rmSync(page, { force: true }); throw error; });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const tab = await context.newPage();
  await tab.goto(`file://${page}`, { waitUntil: 'load' });
  const result = await tab.evaluate(({ fill }) => {
    for (const screen of document.querySelectorAll('.screen')) screen.hidden = true;
    const results = document.getElementById('draw-results');
    results.hidden = false;
    if (fill.head) {
      document.getElementById('draw-result-label').textContent = fill.head.label;
    }
    document.getElementById('draw-result-score').textContent = '4,225';
    document.getElementById('draw-result-best').textContent = '7 day streak';
    const xp = document.getElementById('draw-result-xp');
    xp.hidden = false; xp.textContent = '+62 XP';
    document.getElementById('draw-result-rounds').innerHTML = fill.pills;
    document.getElementById('draw-result-name').textContent = 'Lake Erie';
    const who = document.getElementById('draw-result-who-score');
    if (who) who.textContent = '744';
    document.getElementById('draw-result-components').innerHTML = fill.components;
    const chips = ['Ana 905', 'You 744', 'Ben 640', 'Cy 588'].map((label) => `<button type="button" class="draw-friend-chip"><span class="draw-friend-seal">${label[0]}</span><span class="draw-friend-name">${label.split(' ')[0]}</span><b>${label.split(' ')[1]}</b></button>`).join('');
    document.getElementById('draw-result-round-friends').innerHTML = `<section class="draw-friends">${fill.friendsTitle ? '<p class="draw-friends-title">Friends this round · tap to compare</p>' : ''}<div class="draw-friend-chips">${chips}</div></section>`;
    document.getElementById('draw-share').hidden = false;
    document.getElementById('draw-again').hidden = true;
    const rect = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; };
    const header = rect(document.querySelector('.draw-results-head'));
    const pills = rect(document.getElementById('draw-result-rounds'));
    const card = rect(document.querySelector('.draw-result-card'));
    return { viewH: innerHeight, header, pills, card };
  }, { fill });
  const topChrome = Math.max(result.header.bottom, result.pills.bottom);
  result.visibleStrip = result.card.top - topChrome;
  // The camera strip. After: safeStrip(pills, card) from reveal.js. Before:
  // results framing passed no strip, so frameRevealCap used revealStrip(),
  // fixed reveal-screen geometry (REVEAL_HEADER_H 52, SHEET_PEEK_H 80,
  // round header top 14 when hidden), not the results chrome.
  const viewH = result.viewH;
  if (version === 'after') {
    const safeTop = Math.min(viewH * 0.42, result.pills.bottom + 18);
    result.cameraStrip = { safeTop, safeBottom: Math.max(safeTop + 80, result.card.top - 18) };
  } else {
    const safeTop = Math.min(viewH * 0.36, 14 + 52 + 40);
    result.cameraStrip = { safeTop, safeBottom: Math.max(safeTop + 120, Math.min(viewH * 0.6, viewH - 80 - 24)) };
  }
  result.cameraStrip.height = Math.round(result.cameraStrip.safeBottom - result.cameraStrip.safeTop);
  console.log(JSON.stringify({ version, ...result }));
} finally {
  await browser.close();
  rmSync(page, { force: true });
}
