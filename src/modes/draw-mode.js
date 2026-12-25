import { state } from '../core/state.js';
import { escapeHtml } from '../core/html.js';
import { loadingErrorHtml, loadingSkeletonHtml } from '../core/loading-skeleton.mjs';
import { cachedTopFriendIds, loadTopFriends, progression } from '../account/friends.js';
import { beginDrawInteraction, beginDrawResults, endDrawInteraction, renderStoredDrawPath, renderStoredDrawPaths, syncPenCursor } from '../game/draw-interaction.js';
import { scoreDrawing, displayRoundComponents } from '../game/draw-scoring.js';
import { cancelDrawRevealSequence, createAntipodalRevealSequence, startDrawRevealSequence } from '../game/draw-reveal-sequence.js';
import { vectorToLonLat, globeVectorToLonLat, lonLatToGlobeVector, areaCentroid } from '../game/draw-geometry.js';
import { planReveal, projectedLongestSide } from '../game/draw-far-reveal.js';
import { assetCapToGlobeCap, drawRevealPlan, solveDrawingsRevealPlan, solveGlobeDrawRevealCap } from '../game/draw-reveal-framing.js';
import { DRAW_EXPLAINER_SEEN_KEY, shouldShowDrawExplainer } from '../game/draw-explainer.js';
import { selectDrawTargets } from '../game/draw-selection.js';
import { drawInkColor, ownDrawSealInitials } from '../game/draw-ink.js';
import { shareResult } from '../game/share.js';
import { drawStandingsRows, mountDrawFriendChips, mountDrawStandings, roundDrawingLayers } from './daily-draw-friends.js';
import { streakText } from './daily-streak.js';
import { sketchProgressionAwardFor } from './sketch-awards.js';
import { placeBestLine } from '../game/place-best.js';
import { showLevelUp } from '../account/level-up.js';
import { datelineHeader } from '../game/dateline.js';
import { loadYesterday, yesterdayKey } from '../game/dateline-view.js';

const BEST_KEY = 'where-on-earth-draw-best-v1';
const ATTEMPTS_KEY = 'where-on-earth-draw-attempts-v1';
const POOL_SOURCES = {
  main: 'assets/draw-targets.json',
};
const POOL_LOAD_TIMEOUT_MS = 30_000;
let host;
let pool = [];
const pools = new Map();
const poolLoads = new Map();
let session = [];
let results = [];
let round = 0;
let ui;
let dailySession = null;
let roundFriendsWidget = null;
let resultsSlot = null; // the round the globe view shows, or null off it
let roundFriendsGeneration = 0;
// The completed-friend summary behind both the standings and the globe view:
// one fetch per results screen, shared, so the two screens can never disagree.
let dayFriendsPromise = null;
// A pending enter-at-round request from a standings numeral tap, applied
// once the round's friend chips have mounted (they load everyone at mount).
let pendingPick = null;

function orderedResults() { return [...results].sort((a, b) => Number(a.slot) - Number(b.slot)); }

async function showSketchLevelUp(award) {
  const profile = await progression();
  if (profile && award?.levelAfter > award?.levelBefore && dailySession && !ui.results.hidden) {
    showLevelUp({ award, profile, mode: 'sketch', date: dailySession.date, host: ui.results, returnFocus: ui.resultXp });
  }
}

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
  roundFriendsGeneration++;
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
  beginDrawInteraction({ clue: target.name, clueNote: target.clueNote || (target.source === 'country' ? 'main landmass only' : ''), round, submit: (stroke) => reveal(target, stroke) });
}

function componentLine(label, value, copy) {
  return `<li><span>${label}</span><strong>${value}</strong><small>${copy}</small></li>`;
}

// `score` is either a live score (has .displayed/.raw/.shape, from
// scoreDrawing) or a flat stored round (has plain .location/.shape/.size,
// from the worker). Only the live shape carries the raw distance/area
// figures the Location and Size captions need; a stored round's Shape is
// itself the similarity (724 reads 72%), so only that caption survives.
// `card` is the reveal card or the results card. `compact` is the results
// card: one quiet line, no captions (the selected chip carries the total).
function renderRoundScores(score, card = { components: ui.components, score: ui.score }, compact = false) {
  if (compact) {
    const shown = score?.displayed || displayRoundComponents(score);
    card.components.innerHTML = `<li>Location ${shown.location} · Shape ${shown.shape} · Size ${shown.size}</li>`;
    return;
  }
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

// The results globe strip: under the round pills (the lowest top chrome,
// below the slim header) and above the card, from their real rects.
function resultsStrip() { return host.safeStrip(ui.resultRounds, ui.resultCard); }

// The reveal and results globe: every drawing of the round (capped by
// roundDrawingLayers), the selected person bright (You by default). One
// camera owner per transition: a friend selected, or your drawing alone,
// frames truth plus that drawing through the antipodal sequence; the
// all-view cancels any running sequence and frames the N-cap plan (all
// drawings when one hemisphere holds them, else truth-centred plus the
// drawings that fit). `reframe` false repaints only. The strip is the
// results chrome only while the results screen is up; on the live reveal the
// default reveal strip stays in charge.
function renderAllRoundDrawings(entry, people, selectedFriendId = null, reframe = true) {
  const layers = roundDrawingLayers(people, selectedFriendId, ownDrawSealInitials(), cachedTopFriendIds())
    .map((layer) => ({ ...layer, vectors: layer.points.map(lonLatToGlobeVector) }));
  renderStoredDrawPaths(layers);
  if (!reframe || !layers.length) return;
  const strip = ui.results.hidden ? undefined : resultsStrip();
  const selected = layers.find((layer) => layer.selected);
  if (selected && (selectedFriendId || layers.length === 1)) {
    frameDrawingReveal(entry.target, selected.vectors, undefined, strip);
    return;
  }
  cancelDrawRevealSequence();
  const plan = solveDrawingsRevealPlan(entry.target, layers.map((layer) => layer.vectors));
  host.frameRevealCap(assetCapToGlobeCap(plan.cap), strip);
}

// The All rounds sheet stays for Practice, this screen's only other caller
// (the daily flow drops it: the standings carry the same information, ranked).
// One row is the player's round, or a friend's when the sheet's totals chips
// swap their day in.
function resultRow(entry, index) {
  const slot = Number(entry?.slot ?? index);
  const name = entry?.target?.name || session[slot]?.name || `Round ${slot + 1}`;
  const total = Number(entry?.total ?? entry?.score?.total ?? entry) || 0;
  return `<li><span>${name}</span><strong>${total}</strong></li>`;
}

function renderResultRows(entries) {
  ui.resultList.innerHTML = entries.map((entry, index) => resultRow(entry, index)).join('');
}

// Every player who completed today, ranked, from the one completed-friend
// summary both screens read. `targetIds` is the day's five targets in slot
// order, the columns of every row. Loading is a skeleton, never a false zero;
// a failed fetch shows the error line, not an empty standings.
function renderStandings() {
  const targetIds = orderedResults().map((entry, slot) => entry.target?.id ?? session[slot]?.id ?? `slot:${slot}`);
  const own = {
    displayName: 'You', seal: { initials: ownDrawSealInitials() || 'Y' },
    total: results.reduce((sum, result) => sum + result.score.total, 0),
    rounds: orderedResults().map((entry) => ({ slot: Number(entry.slot), targetId: entry.target?.id, total: entry.score.total })),
  };
  ui.standingsWinner.textContent = '';
  ui.standingsMargin.textContent = '';
  if (!dayFriendsPromise) {
    ui.standingsList.innerHTML = loadingSkeletonHtml('standings', 'rows');
    return;
  }
  dayFriendsPromise.then((friends) => {
    const rows = drawStandingsRows({ own, friends: friends || [], targets: targetIds });
    const winner = rows[0];
    ui.standingsWinner.innerHTML = winner.you
      ? '<em>You</em> won the day'
      : `<em>${escapeHtml(winner.name)}</em> wins the day`;
    ui.standingsMargin.textContent = rows[1] ? `by ${(winner.total - rows[1].total).toLocaleString()}` : '';
    mountDrawStandings({ host: ui.standingsList, rows, onPick: openGlobeAt, ownInk: drawInkColor() });
    paintStandingsDates();
  }).catch(() => {
    ui.standingsList.innerHTML = loadingErrorHtml('standings');
  });
}

// The standings card titles today's group with its date and, under it, shows
// the Yesterday group (scores only, no sketches to open) when this player
// finished yesterday and a friend has a result for it. The worker enforces the
// rule; a failed fetch just leaves the group out. One load per results screen.
let yesterdayLoadedFor = null;
function paintStandingsDates() {
  const date = dailySession?.date;
  if (!date) return;
  const eyebrow = document.getElementById('draw-standings-eyebrow');
  const host = document.getElementById('draw-standings-yesterday');
  if (dailySession.dateWord) {
    // A prior day's review: titled with its own date, and no Yesterday group
    // of its own (only yesterday is on offer, and this is it).
    if (eyebrow) eyebrow.textContent = datelineHeader(dailySession.dateWord, date);
    if (host) host.hidden = true;
    yesterdayLoadedFor = null;
    return;
  }
  if (eyebrow) eyebrow.textContent = datelineHeader('Today', date);
  if (yesterdayLoadedFor === date) return;
  yesterdayLoadedFor = date;
  loadYesterday(host, 'sketch', date, openYesterdaySketch).catch(() => {});
}

// The Yesterday group's tap: yesterday's standings and round review, through
// the same review screens as today's. The back pill returns to today's
// standings (launchDailySketch reopens a finished day as a review). Resolves
// false when yesterday cannot be opened, so the group can say so. The opener
// itself is registered by daily-split (setYesterdaySketchImpl): the session
// modules import draw-mode, so draw-mode importing them back would form a
// cycle the deploy-time version settler cannot version.
let yesterdaySketchImpl = null;
export function setYesterdaySketchImpl(fn) { yesterdaySketchImpl = fn; }

async function openYesterdaySketch() {
  const date = dailySession?.date;
  if (!date || !yesterdaySketchImpl) return false;
  try {
    return await yesterdaySketchImpl({ date: yesterdayKey(date), targets: await getDrawPool() });
  } catch { return false; }
}

// The gold button enters the globe view on round 1 with You showing (the
// mockup). A numeral enters it at that round with that player selected.
function openGlobe({ slot = 0, friendId = null } = {}) {
  ui.standings.hidden = true;
  ui.globeView.hidden = false;
  pendingPick = friendId ? { slot: Number(slot), friendId } : null;
  showResultRound(Number(slot));
}

function openGlobeAt({ slot, friendId }) {
  openGlobe({ slot, friendId });
}

// Back to the standings: the globe view is a step inside the results, not a
// place of its own, so the same back affordance the flow uses returns here.
function showStandings() {
  resultsSlot = null;
  pendingPick = null;
  roundFriendsGeneration++;
  roundFriendsWidget?.destroy();
  roundFriendsWidget = null;
  ui.resultRoundFriends.replaceChildren();
  ui.globeView.hidden = true;
  ui.standings.hidden = false;
  renderStandings();
}

// Friend chips for one played round, on the live reveal and on the results
// card alike. `entry` is a results entry: the own chip shows its stored
// points, a friend chip fetches and swaps theirs in. On the results card
// the chips are ranked and inked, and the card names whose drawing it is.
// Both screens paint every drawing at once; the reveal mount alone paints
// the arrivals without moving the camera, because its sequence has just
// framed truth and the player's drawing.
function mountRoundFriends(entry, resultsCard = false) {
  roundFriendsWidget?.destroy();
  roundFriendsWidget = null;
  if (!dailySession) return;
  const slot = Number(entry.slot);
  const generation = ++roundFriendsGeneration;
  const ownRound = { ...entry.score, points: entry.points || [] };
  // A standings numeral tap enters with that player selected: the chips mount
  // everyone at once, so the pick is applied from the already-loaded round.
  // The request is one-shot: a later remount of this round starts on You.
  const initialFriendId = pendingPick && pendingPick.slot === slot ? pendingPick.friendId : null;
  pendingPick = null;
  Promise.all([
    Promise.resolve(dailySession.friendRoundSummaries?.(slot)),
    loadTopFriends(),
  ]).then(([friends]) => {
    if (generation !== roundFriendsGeneration || !isShowingRound(slot)) return; // the player moved on before friends arrived
    roundFriendsWidget?.destroy();
    roundFriendsWidget = mountDrawFriendChips({
      host: resultsCard ? ui.resultRoundFriends : ui.revealFriends,
      date: dailySession.date,
      slot,
      targetId: entry.target?.id,
      ownRound,
      friends: friends || [],
      renderDrawing: (points, _round, ink) => renderRoundDrawing(entry.target, points, ink),
      renderAll: (people, selectedFriendId, reframe) => renderAllRoundDrawings(entry, people, selectedFriendId, reframe),
      renderScores: resultsCard ? (score, who) => renderResultCard(entry, score, who) : (score) => renderRoundScores(score),
      onInvite: dailySession.onInvite,
      ownInk: drawInkColor(),
      ...(resultsCard
        ? { ranked: true, sheetHost: ui.results, targetName: entry.target?.name }
        : { reframeOnLoad: false }),
    });
    // A numeral tap asked for this player: run the same pick a chip tap does.
    if (initialFriendId) roundFriendsWidget.pickFriend?.(initialFriendId);
  }).catch(() => {});
}

// The reveal outline is the outline the player was scored on: the target's
// silhouette (for countries, the main landmass only), never the full country
// border. The full-outline renderers below survive only as the fallback for a
// target whose silhouette is missing or empty.
function showTruth(target, onComplete) {
  const silhouette = target.silhouette;
  if (Array.isArray(silhouette) && silhouette.length >= 3) {
    host.showSilhouetteOutline(silhouette, true, onComplete);
    return;
  }
  console.warn('[draw] target has no silhouette; revealing its full outline instead', target.id);
  const [lng, lat] = vectorToLonLat(target.centroid);
  if (target.source === 'country') host.showCountryOutline(target.country, { lat, lng }, true, onComplete);
  else if (target.source === 'state') {
    const prefix = target.country === 'Canada' ? 'CA' : 'US';
    host.showRegionOutline(`${prefix}-${target.stateCode}`, { lat, lng }, true, onComplete);
  } else host.showExtentOutline({ kind: 'extent', id: target.id.slice(7) }, true, onComplete);
}

function frameDrawingReveal(target, vectors, onArrival, strip) {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const plan = drawRevealPlan(target, vectors, 4, reducedMotion);
  if (plan.kind === 'antipodal') {
    const globePlan = Object.fromEntries(Object.entries(plan).map(([key, value]) => [key, value?.center ? assetCapToGlobeCap(value) : value]));
    createAntipodalRevealSequence({
      plan: globePlan,
      frameCap: (cap, arrived) => host.frameRevealCap(cap, strip, arrived),
      onTargetArrival: () => onArrival?.(),
    }).start();
    return;
  }
  host.frameRevealCap(solveGlobeDrawRevealCap(target, vectors), strip, onArrival);
}

// The live Sketch reveal's camera: asks the far-reveal planner (scored
// distance plus the size guard) and either runs today's single frame or the
// hold, flight and settle on the answer. onArrival fires once the camera has
// settled, which is when the outline draw-in starts.
function planLiveReveal(target, vectors, distanceKm) {
  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const toLonLat = (point) => (point.length === 3 ? vectorToLonLat(point) : point);
  const toGlobe = (centroid) => lonLatToGlobeVector(vectorToLonLat(centroid));
  const answerRing = target.silhouette.map(toLonLat);
  const strip = host.revealStrip();
  return planReveal({
    guessCentroid: toGlobe(areaCentroid(vectors.map(globeVectorToLonLat))),
    answerCentroid: toGlobe(areaCentroid(answerRing)),
    distanceKm,
    safeWidthPx: state.viewW,
    reducedMotion,
    sizeProbe: () => {
      const view = host.solveCapView(solveGlobeDrawRevealCap(target, vectors), strip);
      return projectedLongestSide(host.projectPointsUnderView(answerRing.map((point) => lonLatToGlobeVector(point)), view));
    },
  });
}

// onArrival fires once the camera has settled on the answer, which is when
// the outline draw-in starts.
function runFarReveal(target, vectors, plan, onArrival) {
  const strip = host.revealStrip();
  const framing = drawRevealPlan(target, vectors, 4, false);
  host.startFarReveal({
    plan,
    guess: plan.path.at(0),
    sketchView: host.solveCapView(assetCapToGlobeCap(framing.drawingCap), strip),
    end: host.solveCapView(assetCapToGlobeCap(framing.targetCap), strip),
    strip,
    ink: drawInkColor(),
    onSettled: onArrival,
  });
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
  syncPenCursor();
  document.getElementById('draw-controls').hidden = true;
  const path = document.getElementById('draw-path'); path.classList.add('submitted');
  path.style.fill = `${drawInkColor()}47`;
  resetRevealCard();
  ui.reveal.hidden = false; ui.reveal.classList.add('waiting');
  ui.revealName.textContent = target.name;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const plan = drawRevealPlan(target, stroke.vectors, 4, reducedMotion);
  const score = scoreDrawing(stroke.vectors, target, { date: dailySession?.date });
  const live = planLiveReveal(target, stroke.vectors, score.raw.distanceKm);
  if (live.kind === 'near' && plan.kind === 'antipodal') {
    frameDrawingReveal(target, stroke.vectors, () => {
      showTruth(target, () => {});
      finishDrawReveal(target, stroke, score);
    });
    return;
  }
  startDrawRevealSequence({
    calculateScore: () => score,
    // Near reveals retain the established single frame; far ones (and tiny
    // answers) fly to the answer first, and the draw-in waits for the landing.
    frame: (onArrival) => (live.kind === 'far'
      ? runFarReveal(target, stroke.vectors, live, onArrival)
      : frameDrawingReveal(target, stroke.vectors, onArrival)),
    showTruth: (onComplete) => showTruth(target, onComplete),
    showScore: (score) => finishDrawReveal(target, stroke, score),
  });
}

// The Daily's results open on the standings (Option 1, Sean 2026-12-14):
// every completed player ranked by total, the winner gilded, each row's five
// round numerals tappable into the globe view. The globe view
// (MOCKUP-RESULTS.html) is one tap away behind the gold button, with a back
// affordance to the standings. Reached at the end of a day and when a
// completed day is reopened. Practice (no daily session) keeps the globe
// screen and the All rounds sheet it has always had.
function showResults() {
  endDrawInteraction(); host.clearReveal(); host.hideScreens(); state.gameMode = 'draw-results';
  roundFriendsWidget?.destroy(); roundFriendsWidget = null;
  const total = results.reduce((sum, result) => sum + result.score.total, 0);
  const prior = bestScore(); const best = Math.max(prior, total);
  if (!dailySession) host.safeSetItem(BEST_KEY, String(best));
  ui.resultScore.textContent = total.toLocaleString();
  ui.resultLabel.textContent = 'Sketch';
  ui.resultBest.textContent = dailySession ? streakText() : `Best ${best.toLocaleString()}`;
  const award = dailySession && sketchProgressionAwardFor(dailySession.date);
  ui.resultXp.hidden = !award;
  if (award) ui.resultXp.textContent = `+${award.total} XP`;
  if (award?.levelAfter > award?.levelBefore) showSketchLevelUp(award);
  const daily = Boolean(dailySession);
  ui.share.hidden = !(daily && dailySession.shareText);
  ui.again.hidden = daily;
  ui.resultRoundFriends.hidden = !daily;
  ui.roundsTotal.textContent = total.toLocaleString();
  renderResultRows(orderedResults());
  ui.roundsSheet.hidden = true;
  ui.results.hidden = false;
  beginDrawResults();
  if (dailySession && !dailySession.completionNotified) {
    dailySession.completionNotified = true;
    Promise.resolve(dailySession.onResults?.(results)).catch(() => {});
  }
  resultsSlot = null;
  pendingPick = null;
  if (!daily) {
    // Practice keeps its screen as it was: the globe card first, with the
    // All rounds sheet and Play again; the standings lead is the Daily's.
    ui.standings.hidden = true;
    ui.globeView.hidden = false;
    ui.globeBack.hidden = true;
    ui.allRounds.hidden = false;
    // Open on the last round played, as always.
    showResultRound(Number(results.at(-1)?.slot ?? 0));
    return;
  }
  // One completed-friend fetch feeds the standings and the globe view.
  // A failed summary fetch keeps its rejection: the standings show the error
  // line, never a fake "no friends" empty state.
  dayFriendsPromise = Promise.resolve(dailySession.friendDaySummaries?.());
  // Open on the standings: the first screen after finishing or reopening.
  ui.globeView.hidden = true;
  ui.standings.hidden = false;
  ui.globeBack.hidden = false;
  ui.allRounds.hidden = true;
  ui.standingsBack.hidden = !dailySession.onLeave; // a prior day's review only
  renderStandings();
}

function isShowingRound(slot) {
  if (resultsSlot !== null) return !ui.results.hidden && !ui.globeView.hidden && resultsSlot === slot;
  return !ui.reveal.hidden && Number(round) - 1 === slot;
}

function renderResultPills() {
  ui.resultRounds.innerHTML = session.map((_, slot) => {
    const entry = results.find((result) => Number(result.slot) === slot);
    const on = slot === resultsSlot;
    return `<button type="button" class="review-pill${on ? ' is-on' : ''}" data-slot="${slot}" aria-pressed="${on}"${entry ? '' : ' disabled'}>${entry ? Number(entry.score.total) || 0 : '–'}</button>`;
  }).join('');
}

// The results card for the round on screen: whose drawing is shown, their
// total, and their three components.
function renderResultCard(entry, score, who = null) {
  ui.resultName.textContent = entry.target.name;
  renderRoundScores(score, { components: ui.resultComponents }, true);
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
  showTruth(entry.target, () => {});
  // Your drawing first; friends' join it when their rounds arrive.
  renderAllRoundDrawings(entry, [{ you: true, points: entry.points || [], ink: drawInkColor() }]);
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

export function startDrawMode() {
  dailySession = null; resultsSlot = null;
  roundFriendsGeneration++; roundFriendsWidget?.destroy(); roundFriendsWidget = null;
  ui?.again && (ui.again.hidden = false);
  pool = pools.get('main') || [];
  if (pool.length < 5) return;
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
  const entry = ui?.entry;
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
    entry: document.getElementById('draw-hub-entry'), reveal: document.getElementById('draw-reveal'), revealName: document.getElementById('draw-reveal-name'),
    score: document.getElementById('draw-reveal-score'), components: document.getElementById('draw-components'), best: document.getElementById('draw-best'), next: document.getElementById('draw-next'),
    results: document.getElementById('draw-results'), resultScore: document.getElementById('draw-result-score'), resultLabel: document.getElementById('draw-result-label'),
    resultBest: document.getElementById('draw-result-best'), resultXp: document.getElementById('draw-result-xp'), again: document.getElementById('draw-again'), share: document.getElementById('draw-share'),
    revealFriends: document.getElementById('draw-reveal-friends'),
    resultRounds: document.getElementById('draw-result-rounds'), resultName: document.getElementById('draw-result-name'),
    resultComponents: document.getElementById('draw-result-components'), resultBestLine: document.getElementById('draw-result-best-line'), resultRoundFriends: document.getElementById('draw-result-round-friends'), resultCard: document.querySelector('.draw-result-card'),
    standings: document.getElementById('draw-standings'), standingsWinner: document.getElementById('draw-standings-winner'), standingsMargin: document.getElementById('draw-standings-margin'),
    standingsList: document.getElementById('draw-standings-list'), sketches: document.getElementById('draw-standings-sketches'),
    globeView: document.getElementById('draw-globe-view'), globeBack: document.getElementById('draw-globe-back'), standingsBack: document.getElementById('draw-standings-back'),
    allRounds: document.getElementById('draw-all-rounds'), roundsSheet: document.getElementById('draw-rounds-sheet'), roundsTotal: document.getElementById('draw-rounds-total'), resultList: document.getElementById('draw-result-list'),
    explainer: document.getElementById('draw-explainer'), explainerStart: document.getElementById('draw-explainer-start'), explainerClose: document.getElementById('draw-explainer-close'), explainerScrim: document.getElementById('draw-explainer-scrim'),
  };
  ui.entry.addEventListener('click', () => startDrawMode());
  ui.next.addEventListener('click', nextRound);
  // The gold button opens the globe view on round 1, You showing (the mockup);
  // the back pill returns to the standings without leaving the results.
  ui.sketches.addEventListener('click', () => openGlobe({ slot: 0 }));
  ui.globeBack.addEventListener('click', showStandings);
  // Back from a prior day's review to where the player was (today's standings).
  ui.standingsBack.addEventListener('click', () => { const leave = dailySession?.onLeave; if (leave) leave(); });
  ui.resultRounds.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-slot]');
    if (!pill || Number(pill.dataset.slot) === resultsSlot) return;
    pendingPick = null; // a plain round switch clears a stale numeral pick
    showResultRound(Number(pill.dataset.slot));
  });
  // The All rounds sheet is Practice's (the Daily's standings replace it):
  // closing it leaves the selected round, globe, and chips as they were.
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
    if (award.levelAfter > award.levelBefore) showSketchLevelUp(award);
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
