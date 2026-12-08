import { state } from '../core/state.js';
import { beginDrawInteraction, beginDrawReview, endDrawInteraction, renderStoredDrawPath } from '../game/draw-interaction.js';
import { scoreDrawing, displayRoundComponents } from '../game/draw-scoring.js';
import { startDrawRevealSequence } from '../game/draw-reveal-sequence.js';
import { vectorToLonLat, globeVectorToLonLat, lonLatToGlobeVector } from '../game/draw-geometry.js';
import { solveGlobeDrawRevealCap } from '../game/draw-reveal-framing.js';
import { DRAW_EXPLAINER_SEEN_KEY, shouldShowDrawExplainer } from '../game/draw-explainer.js';
import { selectDrawTargets } from '../game/draw-selection.js';
import { drawInkColor } from '../game/draw-ink.js';
import { shareResult } from '../game/share.js';
import { mountDrawFriendChips, mountDrawFriendSummary } from './daily-draw-friends.js';
import { sketchProgressionAwardFor } from './sketch-awards.js';

const BEST_KEY = 'where-on-earth-draw-best-v1';
const ATTEMPTS_KEY = 'where-on-earth-draw-attempts-v1';
const POOL_SOURCES = {
  main: 'assets/draw-targets.json',
  small: 'assets/draw-targets-small.json',
};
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
let viewingSlot = null; // the results-screen round viewer's slot, or null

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

function nextRound() {
  host.clearReveal(); ui.reveal.hidden = true; ui.results.hidden = true;
  while (results.some((result) => Number(result.slot) === round)) round++;
  if (round >= session.length) { showResults(); return; }
  const target = session[round]; round++;
  host.hideScreens();
  beginDrawInteraction({ clue: target.name, round, submit: (stroke) => reveal(target, stroke) });
}

function componentLine(label, value, copy) {
  return `<li><span>${label}</span><strong>${value}</strong><small>${copy}</small></li>`;
}

// `score` is either a live score (has .displayed/.raw/.shape, from
// scoreDrawing) or a flat stored round (has plain .location/.shape/.size,
// from the worker). Only the live shape carries the raw distance/area
// figures the captions need; a stored round shows the bare numbers.
function renderRoundScores(score) {
  if (score?.displayed) {
    const sizeDifference = Math.round(Math.abs(score.raw.drawAreaKm2 - score.raw.targetAreaKm2) / score.raw.targetAreaKm2 * 100);
    const sizeFact = sizeDifference === 0 ? 'Same size' : `${sizeDifference}% ${score.raw.drawAreaKm2 > score.raw.targetAreaKm2 ? 'larger' : 'smaller'}`;
    ui.components.innerHTML = componentLine('Location', score.displayed.location, `${Math.round(score.raw.distanceKm).toLocaleString()} km off center`)
      + componentLine('Shape', score.displayed.shape, `${Math.round(score.shape * 100)}% similarity`)
      + componentLine('Size', score.displayed.size, sizeFact);
  } else {
    const shown = displayRoundComponents(score);
    ui.components.innerHTML = componentLine('Location', shown.location, '')
      + componentLine('Shape', shown.shape, '')
      + componentLine('Size', shown.size, '');
  }
  ui.score.textContent = Number(score?.total) || 0;
}

function renderRoundDrawing(targetRef, points) {
  const vectors = (points || []).map(lonLatToGlobeVector);
  if (vectors.length) frameDrawingReveal(targetRef, vectors);
  renderStoredDrawPath(vectors);
  showTruth(targetRef, () => {});
}

// One results row. The player's own Daily rows are buttons that open the
// round viewer; practice rows and a friend's swapped-in rows stay plain.
function resultRow(entry, index, tappable) {
  const slot = Number(entry?.slot ?? index);
  const name = entry?.target?.name || session[slot]?.name || `Round ${slot + 1}`;
  const total = Number(entry?.total ?? entry?.score?.total ?? entry) || 0;
  return tappable
    ? `<li><button type="button" class="draw-result-round" data-slot="${slot}"><span>${name}</span><strong>${total}</strong></button></li>`
    : `<li><span>${name}</span><strong>${total}</strong></li>`;
}

function renderResultRows(entries, tappable) {
  ui.resultList.innerHTML = entries.map((entry, index) => resultRow(entry, index, tappable)).join('');
}

function renderTotalsSummary(sessionLike) {
  if (!sessionLike) return;
  ui.resultScore.textContent = Number(sessionLike.total || 0).toLocaleString();
  const rounds = Array.isArray(sessionLike.rounds) ? sessionLike.rounds : [];
  if (rounds.length) renderResultRows(rounds, Boolean(dailySession && sessionLike.own));
}

// Friend chips for one played round, on the live reveal and in the
// post-game round viewer alike. `entry` is a results entry: the own chip
// shows its stored points, a friend chip fetches and swaps theirs in.
function mountRoundFriends(entry) {
  roundFriendsWidget?.destroy();
  roundFriendsWidget = null;
  if (!dailySession) return;
  const slot = Number(entry.slot);
  const ownRound = { ...entry.score, points: entry.points || [] };
  Promise.resolve(dailySession.friendRoundSummaries?.(slot)).then((friends) => {
    if (!isShowingRound(slot)) return; // the player moved on before friends arrived
    roundFriendsWidget = mountDrawFriendChips({
      host: ui.revealFriends,
      date: dailySession.date,
      slot,
      targetId: entry.target?.id,
      ownRound,
      friends: friends || [],
      renderDrawing: (points) => renderRoundDrawing(entry.target, points),
      renderScores: renderRoundScores,
      onInvite: dailySession.onInvite,
    });
  }).catch(() => {});
}

function mountTotalsFriends(total) {
  totalsFriendsWidget?.destroy();
  totalsFriendsWidget = null;
  if (!dailySession) return;
  const ownSession = { own: true, total, rounds: orderedResults().map(({ target, score, slot }) => ({ target, slot, total: score.total })) };
  Promise.resolve(dailySession.friendDaySummaries?.()).then((friends) => {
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
  host.frameRevealCap(solveGlobeDrawRevealCap(target, vectors), undefined, onArrival);
}

function reveal(target, stroke) {
  state.gameMode = 'draw-reveal'; state.drawInk = false; state.drawStrokeActive = false;
  document.getElementById('draw-controls').hidden = true;
  const path = document.getElementById('draw-path'); path.classList.add('submitted');
  path.style.fill = `${drawInkColor()}47`;
  ui.reveal.hidden = false; ui.reveal.classList.add('waiting');
  ui.revealName.textContent = target.name; ui.score.textContent = 'Scoring…'; ui.components.innerHTML = '';
  startDrawRevealSequence({
    calculateScore: () => scoreDrawing(stroke.vectors, target),
    frame: (onArrival) => frameDrawingReveal(target, stroke.vectors, onArrival),
    showTruth: (onComplete) => showTruth(target, onComplete),
    showScore: (score) => {
    const entry = { target, score, slot: round - 1, points: stroke.vectors.map(globeVectorToLonLat) };
    results.push(entry);
    if (dailySession) dailySession.onRound?.({
      target,
      score,
      drawing: stroke.vectors.map(globeVectorToLonLat),
      round,
    });
    else saveAttempt(target, stroke, score);
    renderRoundScores(score);
    ui.reveal.classList.remove('waiting'); ui.next.textContent = round === session.length ? 'See results' : 'Next round';
    mountRoundFriends(entry);
    },
  });
}

function showResults() {
  endDrawInteraction(); host.clearReveal(); host.hideScreens(); state.gameMode = 'draw-results';
  roundFriendsWidget?.destroy(); roundFriendsWidget = null;
  const total = results.reduce((sum, result) => sum + result.score.total, 0);
  const prior = bestScore(); const best = Math.max(prior, total);
  if (!dailySession) host.safeSetItem(BEST_KEY, String(best));
  ui.resultScore.textContent = total.toLocaleString();
  ui.resultLabel.textContent = dailySession ? 'Sketch complete' : 'Practice complete';
  ui.resultBest.textContent = dailySession ? '5 rounds · 5,000 possible' : `Best ${best.toLocaleString()}`;
  const award = dailySession && sketchProgressionAwardFor(dailySession.date);
  ui.resultXp.hidden = !award;
  if (award) ui.resultXp.textContent = `+${award.total} XP`;
  renderResultRows(orderedResults(), Boolean(dailySession));
  ui.share.hidden = !dailySession;
  ui.again.hidden = Boolean(dailySession);
  ui.results.hidden = false;
  if (dailySession && !dailySession.completionNotified) {
    dailySession.completionNotified = true;
    Promise.resolve(dailySession.onResults?.(results)).catch(() => {});
  }
  mountTotalsFriends(total);
}

function isShowingRound(slot) {
  return !ui.reveal.hidden && (viewingSlot === null ? Number(round) - 1 === slot : viewingSlot === slot);
}

// The post-game round viewer reuses the reveal screen for one stored round.
// It only paints: no onRound, no onResults, no save, streak, XP or postcard.
function openRoundViewer(slot) {
  const entry = results.find((result) => Number(result.slot) === slot);
  if (!dailySession || !entry) return;
  viewingSlot = slot;
  ui.results.hidden = true;
  beginDrawReview({ clue: entry.target.name, round: slot + 1 });
  ui.reveal.hidden = false; ui.reveal.classList.remove('waiting');
  ui.revealName.textContent = entry.target.name;
  ui.next.textContent = 'Back to results';
  renderRoundScores(entry.score);
  renderRoundDrawing(entry.target, entry.points);
  mountRoundFriends(entry);
}

function closeRoundViewer() {
  viewingSlot = null;
  roundFriendsWidget?.destroy(); roundFriendsWidget = null;
  endDrawInteraction(); host.clearReveal();
  ui.reveal.hidden = true;
  state.gameMode = 'draw-results';
  ui.results.hidden = false;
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
  dailySession = null; viewingSlot = null;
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

// The Daily hub reads the loaded main pool to build openDailySketch's
// targets; it does not fetch assets/draw-targets.json a second time. The
// hub can call this before the pool's own fetch (kicked off at boot) has
// resolved, so it awaits that same in-flight load instead of reading an
// empty snapshot: that race, not a data defect, was the Sketch Review bug
// where tapping Review bounced straight back to the Daily hub.
export async function getDrawPool(source = 'main') {
  if (pools.has(source)) return pools.get(source);
  return (await poolLoads.get(source)) || [];
}

export function initDrawMode(main) {
  host = main;
  ui = {
    entry: document.getElementById('draw-hub-entry'), smallEntry: document.getElementById('draw-small-hub-entry'), reveal: document.getElementById('draw-reveal'), revealName: document.getElementById('draw-reveal-name'),
    score: document.getElementById('draw-reveal-score'), components: document.getElementById('draw-components'), next: document.getElementById('draw-next'),
    results: document.getElementById('draw-results'), resultScore: document.getElementById('draw-result-score'), resultLabel: document.getElementById('draw-result-label'),
    resultBest: document.getElementById('draw-result-best'), resultXp: document.getElementById('draw-result-xp'), resultList: document.getElementById('draw-result-list'), again: document.getElementById('draw-again'), share: document.getElementById('draw-share'),
    revealFriends: document.getElementById('draw-reveal-friends'), resultFriends: document.getElementById('draw-result-friends'),
    explainer: document.getElementById('draw-explainer'), explainerStart: document.getElementById('draw-explainer-start'), explainerClose: document.getElementById('draw-explainer-close'), explainerScrim: document.getElementById('draw-explainer-scrim'),
  };
  ui.entry.addEventListener('click', () => startDrawMode('main'));
  ui.smallEntry.addEventListener('click', () => startDrawMode('small'));
  ui.next.addEventListener('click', () => (viewingSlot === null ? nextRound() : closeRoundViewer()));
  ui.resultList.addEventListener('click', (event) => {
    const row = event.target.closest('.draw-result-round');
    if (row) openRoundViewer(Number(row.dataset.slot));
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
    const award = dailySession && sketchProgressionAwardFor(dailySession.date);
    if (!award || ui.results.hidden) return;
    ui.resultXp.hidden = false;
    ui.resultXp.textContent = `+${award.total} XP`;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !ui.explainer.hidden) {
      event.preventDefault();
      dismissDrawExplainer();
    }
  });
  Object.entries(POOL_SOURCES).forEach(([source, url]) => {
    const entry = source === 'main' ? ui.entry : ui.smallEntry;
    poolLoads.set(source, fetch(url).then((response) => response.json()).then((data) => {
      const targets = data.targets || [];
      pools.set(source, targets);
      if (source === 'main') pool = targets;
      entry.disabled = targets.length < 5;
      return targets;
    }).catch(() => []));
  });
}

// The Daily session supplies persisted targets and receives each completed
// round. The practice interaction, scoring, and reveal sequence stay shared.
export function startDailyDrawSession(targets, hooks = {}) {
  if (!Array.isArray(targets) || targets.length !== 5) return false;
  dailySession = hooks;
  viewingSlot = null;
  session = targets;
  results = hooks.results || [];
  round = 0;
  ui.explainer.hidden = true;
  ui.again.hidden = true;
  nextRound();
  return true;
}
