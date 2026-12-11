import { state } from '../core/state.js';
import { beginDrawInteraction, beginDrawResults, endDrawInteraction, renderStoredDrawPath } from '../game/draw-interaction.js';
import { scoreDrawing, displayRoundComponents } from '../game/draw-scoring.js';
import { createAntipodalRevealSequence, startDrawRevealSequence } from '../game/draw-reveal-sequence.js';
import { vectorToLonLat, globeVectorToLonLat, lonLatToGlobeVector } from '../game/draw-geometry.js';
import { assetCapToGlobeCap, drawRevealPlan, solveGlobeDrawRevealCap } from '../game/draw-reveal-framing.js';
import { DRAW_EXPLAINER_SEEN_KEY, shouldShowDrawExplainer } from '../game/draw-explainer.js';
import { selectDrawTargets } from '../game/draw-selection.js';
import { DRAW_INKS, drawInkColor } from '../game/draw-ink.js';
import { formatShortDailyDate } from '../core/format.js';
import { shareResult } from '../game/share.js';
import { createDrawInkAssigner, mountDrawFriendChips, mountDrawFriendSummary } from './daily-draw-friends.js';
import { streakText } from './daily-streak.js';
import { sketchProgressionAwardFor } from './sketch-awards.js';
import { placeBestLine } from '../game/place-best.js';

const BEST_KEY = 'where-on-earth-draw-best-v1';
const ATTEMPTS_KEY = 'where-on-earth-draw-attempts-v1';
const POOL_SOURCES = {
  main: 'assets/draw-targets.json',
  small: 'assets/draw-targets-small.json',
};
const POOL_LOAD_TIMEOUT_MS = 30_000;
let host;
let pool = [];
const pools = new Map();
const poolLoads = new Map();
let activePoolSource = 'main';
let session = [];
let results = [];
let round = 0;
let ui;
let dailySession = null;
let roundFriendsWidget = null;
let totalsFriendsWidget = null;
let resultsSlot = null; // the round the results screen shows, or null off it
let inkFor = null; // friend chip and drawing colors for one results session

function orderedResults() { return [...results].sort((a, b) => Number(a.slot) - Number(b.slot)); }

function saveAttempt(target, stroke, score) {
  let attempts = [];
  try { attempts = JSON.parse(localStorage.getItem(ATTEMPTS_KEY)) || []; } catch { /* unavailable */ }
  attempts.push({ at: new Date().toISOString(), targetId: target.id, vectors: stroke.vectors, repaired: stroke.repaired, score });
  host.safeSetItem(ATTEMPTS_KEY, JSON.stringify(attempts.slice(-100)));
}

function bestScore() {
  try { return Math.max(0, Number.parseInt(localStorage.getItem(BEST_KEY), 10) || 0); } catch { return 0; }
}

// The reveal remains visible while its score and friends request are pending.
// Reset every round-specific surface before exposing it for the next round.
function resetRevealCard() {
  roundFriendsWidget?.destroy();
  roundFriendsWidget = null;
  ui.revealName.textContent = '';
  ui.score.textContent = 'Scoring…';
  ui.components.replaceChildren();
  ui.best.textContent = '';
  ui.best.hidden = true;
  ui.revealFriends.replaceChildren();
}

function resetResultRoundFriends() {
  roundFriendsWidget?.destroy();
  roundFriendsWidget = null;
  ui.resultRoundFriends.replaceChildren();
}

function nextRound() {
  host.clearReveal(); ui.reveal.hidden = true; ui.results.hidden = true; resultsSlot = null;
  while (results.some((result) => Number(result.slot) === round)) round++;
  if (round >= session.length) { showResults(); return; }
  const target = session[round]; round++;
  host.hideScreens();
  beginDrawInteraction({ clue: target.name, clueNote: target.source === 'country' ? 'main landmass only' : '', round, submit: (stroke) => reveal(target, stroke) });
}

function componentLine(label, value, copy) {
  return `<li><span>${label}</span><strong>${value}</strong><small>${copy}</small></li>`;
}

// `score` is either a live score (has .displayed/.raw/.shape, from
// scoreDrawing) or a flat stored round (has plain .location/.shape/.size,
// from the worker). Only the live shape carries the raw distance/area
// figures the Location and Size captions need; a stored round's Shape is
// itself the similarity (724 reads 72%), so only that caption survives.
// `card` is the reveal card or the results card.
function renderRoundScores(score, card = { components: ui.components, score: ui.score }) {
  if (score?.displayed) {
    const sizeDifference = Math.round(Math.abs(score.raw.drawAreaKm2 - score.raw.targetAreaKm2) / score.raw.targetAreaKm2 * 100);
    const sizeFact = sizeDifference === 0 ? 'Same size' : `${sizeDifference}% ${score.raw.drawAreaKm2 > score.raw.targetAreaKm2 ? 'larger' : 'smaller'}`;
    card.components.innerHTML = componentLine('Location', score.displayed.location, `${Math.round(score.raw.distanceKm).toLocaleString()} km off center`)
      + componentLine('Shape', score.displayed.shape, `${Math.round(score.shape * 100)}% similarity`)
      + componentLine('Size', score.displayed.size, sizeFact);
  } else {
    const shown = displayRoundComponents(score);
    card.components.innerHTML = componentLine('Location', shown.location, '')
      + componentLine('Shape', shown.shape, `${Math.round(shown.shape / 10)}% similarity`)
      + componentLine('Size', shown.size, '');
  }
  card.score.textContent = Number(score?.total) || 0;
}

function renderBestLine(target, line) {
  if (!line) return;
  const best = dailySession?.bestFor?.(target?.id);
  const text = placeBestLine(best, { newBest: dailySession?.isNewBest?.(target?.id) });
  line.hidden = !text;
  line.textContent = text;
}

function refreshVisibleBest() {
  const entry = resultsSlot === null ? results.at(-1) : results.find((result) => Number(result.slot) === resultsSlot);
  if (!entry) return;
  renderBestLine(entry.target, resultsSlot === null ? ui.best : ui.resultBestLine);
}

function renderRoundDrawing(targetRef, points, ink = null) {
  const vectors = (points || []).map(lonLatToGlobeVector);
  if (vectors.length) frameDrawingReveal(targetRef, vectors);
  renderStoredDrawPath(vectors, ink);
  showTruth(targetRef, () => {});
}

// One row of the All rounds sheet: the player's round, or a friend's when
// the sheet's totals chips swap their day in.
function resultRow(entry, index) {
  const slot = Number(entry?.slot ?? index);
  const name = entry?.target?.name || session[slot]?.name || `Round ${slot + 1}`;
  const total = Number(entry?.total ?? entry?.score?.total ?? entry) || 0;
  return `<li><span>${name}</span><strong>${total}</strong></li>`;
}

function renderResultRows(entries) {
  ui.resultList.innerHTML = entries.map((entry, index) => resultRow(entry, index)).join('');
}

function renderTotalsSummary(sessionLike) {
  if (!sessionLike) return;
  ui.roundsTotal.textContent = Number(sessionLike.total || 0).toLocaleString();
  const rounds = Array.isArray(sessionLike.rounds) ? sessionLike.rounds : [];
  if (rounds.length) renderResultRows(rounds);
}

// Friend chips for one played round, on the live reveal and on the results
// card alike. `entry` is a results entry: the own chip shows its stored
// points, a friend chip fetches and swaps theirs in. On the results card
// the chips are ranked and inked, and the card names whose drawing it is.
function mountRoundFriends(entry, resultsCard = false) {
  roundFriendsWidget?.destroy();
  roundFriendsWidget = null;
  if (!dailySession) return;
  const slot = Number(entry.slot);
  const ownRound = { ...entry.score, points: entry.points || [] };
  Promise.resolve(dailySession.friendRoundSummaries?.(slot)).then((friends) => {
    if (!isShowingRound(slot)) return; // the player moved on before friends arrived
    roundFriendsWidget?.destroy();
    roundFriendsWidget = mountDrawFriendChips({
      host: resultsCard ? ui.resultRoundFriends : ui.revealFriends,
      date: dailySession.date,
      slot,
      targetId: entry.target?.id,
      ownRound,
      friends: friends || [],
      renderDrawing: (points, _round, ink) => renderRoundDrawing(entry.target, points, ink),
      renderScores: resultsCard ? (score, who) => renderResultCard(entry, score, who) : (score) => renderRoundScores(score),
      onInvite: dailySession.onInvite,
      ...(resultsCard && { ranked: true, ownInk: drawInkColor(), inkFor, sheetHost: ui.results, targetName: entry.target?.name }),
    });
  }).catch(() => {});
}

function mountTotalsFriends(total) {
  totalsFriendsWidget?.destroy();
  totalsFriendsWidget = null;
  if (!dailySession) return;
  const ownSession = { total, rounds: orderedResults().map(({ target, score, slot }) => ({ target, slot, total: score.total })) };
  Promise.resolve(dailySession.friendDaySummaries?.()).then((friends) => {
    totalsFriendsWidget?.destroy();
    totalsFriendsWidget = mountDrawFriendSummary({
      host: ui.resultFriends,
      ownSession,
      friends: friends || [],
      loadFriendSession: dailySession.loadFriendSession,
      renderSession: renderTotalsSummary,
    });
  }).catch(() => {});
}

function showTruth(target, onComplete) {
  const [lng, lat] = vectorToLonLat(target.centroid);
  if (target.source === 'country') host.showCountryOutline(target.country, { lat, lng }, true, onComplete);
  else if (target.source === 'state') {
    const prefix = target.country === 'Canada' ? 'CA' : 'US';
    host.showRegionOutline(`${prefix}-${target.stateCode}`, { lat, lng }, true, onComplete);
  } else host.showExtentOutline({ kind: 'extent', id: target.id.slice(7) }, true, onComplete);
}

function frameDrawingReveal(target, vectors, onArrival) {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const plan = drawRevealPlan(target, vectors, 4, reducedMotion);
  if (plan.kind === 'antipodal') {
    const globePlan = Object.fromEntries(Object.entries(plan).map(([key, value]) => [key, value?.center ? assetCapToGlobeCap(value) : value]));
    createAntipodalRevealSequence({
      plan: globePlan,
      frameCap: (cap, arrived) => host.frameRevealCap(cap, undefined, arrived),
      onTargetArrival: () => onArrival?.(),
    }).start();
    return;
  }
  host.frameRevealCap(solveGlobeDrawRevealCap(target, vectors), undefined, onArrival);
}

function finishDrawReveal(target, stroke, score) {
  const entry = { target, score, slot: round - 1, points: stroke.vectors.map(globeVectorToLonLat) };
  results.push(entry);
  if (dailySession) dailySession.onRound?.({ target, score, drawing: stroke.vectors.map(globeVectorToLonLat), round });
  else saveAttempt(target, stroke, score);
  renderRoundScores(score);
  renderBestLine(target, ui.best);
  ui.reveal.classList.remove('waiting'); ui.next.textContent = round === session.length ? 'See results' : 'Next round';
  mountRoundFriends(entry);
}

function reveal(target, stroke) {
  state.gameMode = 'draw-reveal'; state.drawInk = false; state.drawStrokeActive = false;
  document.getElementById('draw-controls').hidden = true;
  const path = document.getElementById('draw-path'); path.classList.add('submitted');
  path.style.fill = `${drawInkColor()}47`;
  resetRevealCard();
  ui.reveal.hidden = false; ui.reveal.classList.add('waiting');
  ui.revealName.textContent = target.name;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const plan = drawRevealPlan(target, stroke.vectors, 4, reducedMotion);
  if (plan.kind === 'antipodal') {
    const score = scoreDrawing(stroke.vectors, target);
    frameDrawingReveal(target, stroke.vectors, () => {
      showTruth(target, () => {});
      finishDrawReveal(target, stroke, score);
    });
    return;
  }
  startDrawRevealSequence({
    calculateScore: () => scoreDrawing(stroke.vectors, target),
    // Normal and reduced-motion reveals retain the established single frame.
    frame: (onArrival) => frameDrawingReveal(target, stroke.vectors, onArrival),
    showTruth: (onComplete) => showTruth(target, onComplete),
    showScore: (score) => finishDrawReveal(target, stroke, score),
  });
}

// The results screen is the globe screen (MOCKUP-RESULTS.html): a header
// with the day total, a round selector, and one card for the selected round,
// whose globe shows its truth outline and exactly one drawing. Reached at
// the end of a day and when a completed day is reopened alike.
function showResults() {
  endDrawInteraction(); host.clearReveal(); host.hideScreens(); state.gameMode = 'draw-results';
  roundFriendsWidget?.destroy(); roundFriendsWidget = null;
  const total = results.reduce((sum, result) => sum + result.score.total, 0);
  const prior = bestScore(); const best = Math.max(prior, total);
  if (!dailySession) host.safeSetItem(BEST_KEY, String(best));
  ui.resultScore.textContent = total.toLocaleString();
  ui.resultLabel.textContent = dailySession ? `Daily Draw · ${formatShortDailyDate(dailySession.date)}` : 'Practice';
  ui.resultBest.textContent = dailySession ? streakText() : `Best ${best.toLocaleString()}`;
  const award = dailySession && sketchProgressionAwardFor(dailySession.date);
  ui.resultXp.hidden = !award;
  if (award) ui.resultXp.textContent = `+${award.total} XP`;
  ui.roundsTotal.textContent = total.toLocaleString();
  renderResultRows(orderedResults());
  ui.roundsSheet.hidden = true;
  ui.share.hidden = !dailySession;
  ui.again.hidden = Boolean(dailySession);
  ui.resultRoundFriends.hidden = !dailySession;
  inkFor = createDrawInkAssigner(drawInkColor(), DRAW_INKS.map(([, , color]) => color));
  ui.results.hidden = false;
  beginDrawResults();
  if (dailySession && !dailySession.completionNotified) {
    dailySession.completionNotified = true;
    Promise.resolve(dailySession.onResults?.(results)).catch(() => {});
  }
  mountTotalsFriends(total);
  // Open on the last round played: the newest entry after a live day, the
  // highest slot for a stored day (its entries arrive in slot order).
  showResultRound(Number(results.at(-1)?.slot ?? 0));
}

function isShowingRound(slot) {
  if (resultsSlot !== null) return !ui.results.hidden && resultsSlot === slot;
  return !ui.reveal.hidden && Number(round) - 1 === slot;
}

function renderResultPills() {
  ui.resultRounds.innerHTML = session.map((_, slot) => {
    const entry = results.find((result) => Number(result.slot) === slot);
    const on = slot === resultsSlot;
    return `<button type="button" class="review-pill${on ? ' is-on' : ''}" data-slot="${slot}" aria-pressed="${on}"${entry ? '' : ' disabled'}>${slot + 1}<b>${entry ? Number(entry.score.total) || 0 : '–'}</b></button>`;
  }).join('');
}

// The results card for the round on screen: whose drawing is shown, their
// total, and their three components.
function renderResultCard(entry, score, who = null) {
  ui.resultName.textContent = entry.target.name;
  ui.resultWhoName.textContent = who?.name || 'You';
  renderRoundScores(score, { components: ui.resultComponents, score: ui.resultWhoScore });
  renderBestLine(entry.target, ui.resultBestLine);
}

// Switching rounds only paints: no onRound, no onResults, no save, streak,
// XP or postcard. The player's own drawing comes back in their own ink.
function showResultRound(slot) {
  const entry = results.find((result) => Number(result.slot) === slot);
  if (!entry) return;
  resultsSlot = slot;
  renderResultPills();
  host.clearReveal();
  resetResultRoundFriends();
  renderResultCard(entry, entry.score);
  renderRoundDrawing(entry.target, entry.points, drawInkColor());
  mountRoundFriends(entry, true);
}

function markDrawExplainerSeen() {
  host.safeSetItem(DRAW_EXPLAINER_SEEN_KEY, '1');
}

function beginDrawSession() {
  if (pool.length < 5) return;
  ui.explainer.hidden = true;
  session = selectDrawTargets(pool); results = []; round = 0; nextRound();
}

function dismissDrawExplainer() {
  markDrawExplainerSeen();
  ui.explainer.hidden = true;
  ui.entry.focus();
}

export function startDrawMode(poolSource = activePoolSource) {
  dailySession = null; resultsSlot = null;
  roundFriendsWidget?.destroy(); roundFriendsWidget = null;
  totalsFriendsWidget?.destroy(); totalsFriendsWidget = null;
  ui?.again && (ui.again.hidden = false);
  pool = pools.get(poolSource) || [];
  if (pool.length < 5) return;
  activePoolSource = poolSource;
  if (shouldShowDrawExplainer()) {
    markDrawExplainerSeen();
    ui.explainer.hidden = false;
    ui.explainerStart.focus();
    return;
  }
  beginDrawSession();
}

// The Daily Sketch launcher reads the loaded main pool to build openDailySketch's
// targets; it does not fetch assets/draw-targets.json a second time. The
// launcher can call this before the pool's own fetch (kicked off at boot) has
// resolved, so it awaits that same in-flight load instead of reading an
// empty snapshot: that race, not a data defect, was the Sketch Review bug
// where tapping Review bounced straight back home.
export async function getDrawPool(source = 'main') {
  if (pools.has(source)) return pools.get(source);
  return loadDrawPool(source);
}

function loadDrawPool(source) {
  const pending = poolLoads.get(source);
  if (pending) return pending;
  const url = POOL_SOURCES[source];
  if (!url) return Promise.reject(new Error(`Unknown draw pool: ${source}`));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), POOL_LOAD_TIMEOUT_MS);
  const entry = source === 'main' ? ui?.entry : ui?.smallEntry;
  const load = fetch(url, { signal: controller.signal })
    .then((response) => {
      if (!response.ok) throw new Error(`Could not load draw pool (${response.status})`);
      return response.json();
    })
    .then((data) => {
      const targets = data.targets || [];
      pools.set(source, targets);
      if (source === 'main') pool = targets;
      if (entry) entry.disabled = targets.length < 5;
      return targets;
    })
    .catch((error) => {
      // A failed request must not poison this page session: a later tap can retry.
      if (poolLoads.get(source) === load) poolLoads.delete(source);
      if (entry) entry.disabled = true;
      throw error;
    })
    .finally(() => clearTimeout(timeout));
  poolLoads.set(source, load);
  return load;
}

export function initDrawMode(main) {
  host = main;
  ui = {
    entry: document.getElementById('draw-hub-entry'), smallEntry: document.getElementById('draw-small-hub-entry'), reveal: document.getElementById('draw-reveal'), revealName: document.getElementById('draw-reveal-name'),
    score: document.getElementById('draw-reveal-score'), components: document.getElementById('draw-components'), best: document.getElementById('draw-best'), next: document.getElementById('draw-next'),
    results: document.getElementById('draw-results'), resultScore: document.getElementById('draw-result-score'), resultLabel: document.getElementById('draw-result-label'),
    resultBest: document.getElementById('draw-result-best'), resultXp: document.getElementById('draw-result-xp'), resultList: document.getElementById('draw-result-list'), again: document.getElementById('draw-again'), share: document.getElementById('draw-share'),
    revealFriends: document.getElementById('draw-reveal-friends'), resultFriends: document.getElementById('draw-result-friends'),
    resultRounds: document.getElementById('draw-result-rounds'), resultName: document.getElementById('draw-result-name'), resultWhoName: document.getElementById('draw-result-who-name'), resultWhoScore: document.getElementById('draw-result-who-score'),
    resultComponents: document.getElementById('draw-result-components'), resultBestLine: document.getElementById('draw-result-best-line'), resultRoundFriends: document.getElementById('draw-result-round-friends'),
    allRounds: document.getElementById('draw-all-rounds'), roundsSheet: document.getElementById('draw-rounds-sheet'), roundsTotal: document.getElementById('draw-rounds-total'),
    explainer: document.getElementById('draw-explainer'), explainerStart: document.getElementById('draw-explainer-start'), explainerClose: document.getElementById('draw-explainer-close'), explainerScrim: document.getElementById('draw-explainer-scrim'),
  };
  ui.entry.addEventListener('click', () => startDrawMode('main'));
  ui.smallEntry.addEventListener('click', () => startDrawMode('small'));
  ui.next.addEventListener('click', nextRound);
  ui.resultRounds.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-slot]');
    if (pill && Number(pill.dataset.slot) !== resultsSlot) showResultRound(Number(pill.dataset.slot));
  });
  // All rounds is a sheet over the same screen: closing it leaves the
  // selected round, globe, and chips exactly as they were.
  ui.allRounds.addEventListener('click', () => { ui.roundsSheet.hidden = false; });
  ui.roundsSheet.addEventListener('click', (event) => {
    if (event.target.closest('[data-sheet-close]')) ui.roundsSheet.hidden = true;
  });
  ui.again.addEventListener('click', () => {
    if (!dailySession) startDrawMode();
  });
  ui.share.addEventListener('click', () => {
    if (dailySession?.shareText) shareResult(dailySession.shareText(results), ui.share);
  });
  ui.explainerStart.addEventListener('click', beginDrawSession);
  ui.explainerClose.addEventListener('click', dismissDrawExplainer);
  ui.explainerScrim.addEventListener('click', dismissDrawExplainer);
  window.addEventListener('sketch-progression-award', () => {
    // Completion advanced the streak just before this event.
    if (dailySession && !ui.results.hidden) ui.resultBest.textContent = streakText();
    const award = dailySession && sketchProgressionAwardFor(dailySession.date);
    if (!award || ui.results.hidden) return;
    ui.resultXp.hidden = false;
    ui.resultXp.textContent = `+${award.total} XP`;
  });
  window.addEventListener('sketch-place-bests', refreshVisibleBest);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !ui.explainer.hidden) {
      event.preventDefault();
      dismissDrawExplainer();
    }
  });
  Object.keys(POOL_SOURCES).forEach((source) => {
    loadDrawPool(source).catch(() => {});
  });
}

// The Daily session supplies persisted targets and receives each completed
// round. The practice interaction, scoring, and reveal sequence stay shared.
export function startDailyDrawSession(targets, hooks = {}) {
  if (!Array.isArray(targets) || targets.length !== 5) return false;
  dailySession = hooks;
  dailySession.onBests = refreshVisibleBest;
  resultsSlot = null;
  session = targets;
  results = hooks.results || [];
  round = 0;
  ui.explainer.hidden = true;
  ui.again.hidden = true;
  nextRound();
  return true;
}
