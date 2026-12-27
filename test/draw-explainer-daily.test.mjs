import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DRAW_EXPLAINER_SEEN_KEY, practiceTarget, shouldShowDailyExplainer } from '../src/game/draw-explainer.js';
import { hasLocalDailyDrawHistory } from '../src/modes/daily-draw.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const drawModeSource = readFileSync(new URL('../src/modes/draw-mode.js', import.meta.url), 'utf8');
const card = html.slice(html.indexOf('<section id="draw-explainer"'), html.indexOf('</section>', html.indexOf('<section id="draw-explainer"')));

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

test('the Daily explainer gate: first Daily only, no rounds yet, flag unset', () => {
  assert.equal(shouldShowDailyExplainer({ firstDaily: true, rounds: 0 }, memoryStorage()), true);
  assert.equal(shouldShowDailyExplainer({ firstDaily: false, rounds: 0 }, memoryStorage()), false, 'local history exists');
  assert.equal(shouldShowDailyExplainer({ firstDaily: true, rounds: 2 }, memoryStorage()), false, 'session already has rounds');
  assert.equal(shouldShowDailyExplainer({ firstDaily: true, rounds: 0 }, memoryStorage({ [DRAW_EXPLAINER_SEEN_KEY]: '1' })), false, 'explainer already seen');
  assert.equal(shouldShowDailyExplainer({ rounds: 0 }, memoryStorage()), false, 'a past-day review never sets firstDaily');
});

test('hasLocalDailyDrawHistory counts played rounds, not a freshly dealt empty day', () => {
  const saved = globalThis.localStorage;
  const withSessions = (sessions) => {
    globalThis.localStorage = { getItem: () => JSON.stringify(sessions), setItem: () => {} };
  };
  try {
    withSessions({});
    assert.equal(hasLocalDailyDrawHistory(), false);
    withSessions({ '2099-01-02': { date: '2099-01-02', rounds: [] } });
    assert.equal(hasLocalDailyDrawHistory(), false);
    withSessions({ '2099-01-02': { date: '2099-01-02', rounds: [{ slot: 0 }] } });
    assert.equal(hasLocalDailyDrawHistory(), true);
  } finally { globalThis.localStorage = saved; }
});

test('the practice target is Texas, or India when Texas is in the deal', () => {
  const pool = ['state:texas', 'country:India', 'country:Italy', 'country:Peru'].map((id) => ({ id }));
  assert.equal(practiceTarget(pool, [{ id: 'country:Peru' }])?.id, 'state:texas');
  assert.equal(practiceTarget(pool, [{ id: 'state:texas' }, { id: 'country:Peru' }])?.id, 'country:India');
  assert.equal(practiceTarget([], []), null);
  const real = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url))).targets;
  assert.ok(practiceTarget(real, [])?.silhouette?.length >= 3, 'Texas is in the real pool with a silhouette');
});

test('the explainer card carries the trimmed copy, weights and corrected total', () => {
  assert.match(card, /<h2 id="draw-explainer-title">How Sketch works<\/h2>/);
  assert.match(card, />Draw each place from memory, where it sits on the globe\. No borders shown\. No timer\.</);
  assert.match(card, /<p class="draw-explainer__step">Spin, zoom, tap Draw, draw one closed loop\.<\/p>/);
  for (const label of ['Location · 50%', 'Shape · 30%', 'Size · 20%']) assert.match(card, new RegExp(`<strong>${label}</strong>`));
  assert.match(card, /<span>Location<b>940<\/b><\/span><span>Shape<b>720<\/b><\/span><span>Size<b>680<\/b><\/span><span class="draw-explainer__total">Total<b>822<\/b>/);
  assert.ok(!card.includes('812'));
  assert.match(card, /Countries: main landmass only\. For lakes, seas and deserts, draw the area itself\./);
  assert.ok(!/1,000/.test(card), 'the out-of-1,000 phrasing is gone');
  assert.equal(0.5 * 940 + 0.3 * 720 + 0.2 * 680, 822);
});

test('the metric rows have no subtitle spans', () => {
  const rows = card.split('draw-explainer__metric"').slice(1);
  assert.equal(rows.length, 3);
  for (const row of rows) assert.ok(!/<div><strong>[^<]*<\/strong><span>/.test(row), 'no subtitle span after the strong label');
});

test('card buttons per entry: Practice has no offer, the Daily has the offer and its own start label', () => {
  assert.match(card, /<button id="draw-explainer-start"[^>]*>Start drawing<\/button>/);
  assert.match(card, /<button id="draw-explainer-practice"[^>]*hidden>Try a practice shape first<\/button>/);
  assert.match(drawModeSource, /ui\.explainerStart\.textContent = daily \? "Start today's Sketch" : 'Start drawing'/);
  assert.match(drawModeSource, /ui\.explainerPractice\.hidden = !daily/);
  assert.match(drawModeSource, /openDrawExplainer\('practice'\)/);
  assert.match(drawModeSource, /openDrawExplainer\('daily'\)/);
});

test('every Daily exit from the card continues into round 1', () => {
  const dismiss = drawModeSource.slice(drawModeSource.indexOf('function dismissDrawExplainer'), drawModeSource.indexOf('function startFromExplainer'));
  assert.match(dismiss, /explainerEntry === 'daily' && dailySession\) \{ nextRound\(\); return; \}/);
  assert.match(drawModeSource, /ui\.explainerClose\.addEventListener\('click', dismissDrawExplainer\)/);
  assert.match(drawModeSource, /ui\.explainerScrim\.addEventListener\('click', dismissDrawExplainer\)/);
  assert.match(drawModeSource, /event\.key === 'Escape' && !ui\.explainer\.hidden\) \{\s*event\.preventDefault\(\);\s*dismissDrawExplainer\(\)/);
  const start = drawModeSource.slice(drawModeSource.indexOf('function startFromExplainer'), drawModeSource.indexOf('function openDrawExplainer'));
  assert.match(start, /explainerEntry === 'daily' && dailySession\) \{ ui\.explainer\.hidden = true; nextRound\(\); return; \}/);
});

// finishDrawReveal is module-local; extract it the way draw-mode.test.mjs
// extracts showTruth, with its free variables supplied as recorders.
function loadFinishDrawReveal() {
  const start = drawModeSource.indexOf('function finishDrawReveal(target, stroke, score) {');
  const end = drawModeSource.indexOf('\n}\n', start) + 2;
  return new Function('practiceActive', 'ui', 'renderRoundScores', 'results', 'dailySession', 'saveAttempt', 'renderBestLine', 'mountRoundFriends', 'round', 'session', 'globeVectorToLonLat',
    `${drawModeSource.slice(start, end)}; return finishDrawReveal;`);
}

function practiceHarness(practiceActive) {
  const calls = [];
  const results = [];
  const ui = { practiceNote: { hidden: true }, next: { textContent: '' }, reveal: { classList: { remove: (name) => calls.push(`remove:${name}`) } }, best: {} };
  const dailySession = { onRound: () => calls.push('onRound') };
  const run = loadFinishDrawReveal()(practiceActive, ui, () => calls.push('renderRoundScores'), results, dailySession,
    () => calls.push('saveAttempt'), () => calls.push('renderBestLine'), () => calls.push('mountRoundFriends'), 1, [{}, {}, {}, {}, {}], () => [0, 0]);
  run({ id: 'state:texas' }, { vectors: [[0, 0, 1]] }, { total: 500 });
  return { calls, results, ui };
}

test('the practice reveal records nothing and its Next starts the real round 1', () => {
  const { calls, results, ui } = practiceHarness(true);
  assert.equal(results.length, 0, 'no results push');
  assert.ok(!calls.includes('onRound'), 'no onRound');
  assert.ok(!calls.includes('saveAttempt'), 'no saveAttempt');
  assert.ok(!calls.includes('mountRoundFriends'), 'no friends data');
  assert.ok(!calls.includes('renderBestLine'), 'no best');
  assert.ok(calls.includes('renderRoundScores'), 'the three components still render');
  assert.equal(ui.practiceNote.hidden, false);
  assert.equal(ui.next.textContent, "Start today's Sketch");
  assert.match(html, /<p id="draw-practice-note"[^>]*>Practice only\. Not saved or shared\.<\/p>/);
});

test('a real round still records through the same function', () => {
  const { calls, results } = practiceHarness(false);
  assert.equal(results.length, 1);
  assert.ok(calls.includes('onRound'));
});

test('practice Next and Skip both go to the real round 1, and the practice reveal is scored with no date', () => {
  assert.match(drawModeSource, /function nextRound\(\) \{[^}]*practiceActive = false; ui\.practiceNote\.hidden = true;/);
  assert.match(drawModeSource, /function leavePractice\(\) \{ nextRound\(\); \}/);
  assert.match(drawModeSource, /ui\.next\.addEventListener\('click', nextRound\)/);
  assert.match(drawModeSource, /label: 'Practice', onSkip: leavePractice/);
  assert.match(drawModeSource, /practiceActive \? scoreDrawing\(stroke\.vectors, target, \{\}\)\s*: scoreDrawing\(stroke\.vectors, target, \{ date: dailySession\?\.date \}\)/);
  const interaction = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(interaction, /label = null, onSkip = null/);
  assert.match(html, /<span id="draw-clue-note"[^>]*>main landmass only<\/span><button id="draw-skip"[^>]*hidden>Skip<\/button><\/header>/);
  assert.match(interaction, /label \?\? `Round \$\{round\} of 5`/);
});

test('the explainer styles exist with the specified values', () => {
  const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
  assert.match(css, /\.draw-explainer__step \{ margin: 0 22px 4px; color: var\(--ink-hi\); font-size: var\(--fs-body\); font-weight: 700; line-height: 1\.35; text-align: center; \}/);
  assert.match(css, /\.draw-explainer__practice \{ width: 100%; min-height: 44px; margin-top: 8px; background: transparent; border: 1px solid rgba\(var\(--rgb-line\),\.35\); border-radius: 999px; color: var\(--ink-hi\); font-weight: 700; font-size: var\(--fs-base\);/);
});
