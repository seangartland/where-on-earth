import { state } from '../core/state.js';
import { cachedOwnProfile, cachedTopFriendIds, loadTopFriends, progression } from '../account/friends.js';
import { isSignedIn } from '../account/session.js';
import { paintXpSlot } from '../account/xp-slot.js';
import { beginDrawInteraction, beginDrawResults, endDrawInteraction, renderStoredDrawPath, renderStoredDrawPaths, syncPenCursor } from '../game/draw-interaction.js';
import { scoreDrawing, displayRoundComponents } from '../game/draw-scoring.js';
import { cancelDrawRevealSequence, createAntipodalRevealSequence, startDrawRevealSequence } from '../game/draw-reveal-sequence.js';
import { vectorToLonLat, globeVectorToLonLat, lonLatToGlobeVector, areaCentroid } from '../game/draw-geometry.js';
import { planReveal, projectedLongestSide } from '../game/draw-far-reveal.js';
import { assetCapToGlobeCap, drawRevealPlan, solveDrawingsRevealPlan, solveGlobeDrawRevealCap } from '../game/draw-reveal-framing.js';
import { DRAW_EXPLAINER_SEEN_KEY, practiceTarget, shouldShowDailyExplainer, shouldShowDrawExplainer } from '../game/draw-explainer.js';
import { selectDrawTargets } from '../game/draw-selection.js';
import { drawInkColor, ownDrawSealInitials } from '../game/draw-ink.js';
import { drawingThumbSvg } from '../game/draw-thumb.js';
import { rankText } from '../game/friend-rows.js';
import { shareResult } from '../game/share.js';
import { BOARD_CAP, cachedDayFriends, drawStandingsRows, ghostBoardRows, mountDrawBoardHead, mountDrawFriendChips, mountDrawStandings, prefetchFriendRounds, rememberDayFriends, roundDrawingLayers } from './daily-draw-friends.js';
import { streakText } from './daily-streak.js';
import { sketchProgressionAwardFor } from './sketch-awards.js';
import { placeBestLine } from '../game/place-best.js';
import { showLevelUp } from '../account/level-up.js';
import { eyebrowDate } from '../game/dateline.js';
import { loadYesterdayLine, yesterdayKey } from '../game/dateline-view.js';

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
// The Daily card's optional practice shape is running (or its reveal is up).
let practiceActive = false;
// How the explainer card was opened: 'practice' (the hub) or 'daily'.
let explainerEntry = 'practice';

function orderedResults() { return [...results].sort((a, b) => Number(a.slot) - Number(b.slot)); }

// The level-up overlay waits for the screen to settle (K8, as Pin's
// queueLevelUp): this long after the results paint, never during a reflow,
// and only if this is still the same visit to the results screen.
function queueSketchLevelUp(epoch, award, profile, returnFocus) {
  if (!(profile && award?.levelAfter > award?.levelBefore)) return;
  const open = () => {
    if (epoch !== standingsEpoch || !dailySession || ui.results.hidden) return;
    showLevelUp({ award, profile, mode: 'sketch', date: dailySession.date, host: ui.results, returnFocus });
  };
  setTimeout(open, Math.max(0, settledAt - performance.now()));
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
  // Leaving the practice shape (Skip or its Next) lands here: round 1 is real.
  practiceActive = false; ui.practiceNote.hidden = true;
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

// The Sketch results sheet (Mockup B). It is the Pin Ledger shell: hero,
// meta, XP toggle, Friends board, one-line Yesterday, sticky dock. Late
// content grows downward and the dock never moves after first paint. Every
// player who completed today is ranked from the one completed-friend summary
// the standings and the globe view share. `targetIds` is the day's five
// targets in slot order, the columns of every row.
const FRIEND_COUNT_KEY = 'woe-sketch-friend-count';
const SETTLE_MS = 600;
let standingsEpoch = 0;
let settledAt = 0;
let boardExpanded = false;
// Today's session, held while Yesterday's review is up, so "‹ Today" restores
// it instantly instead of reopening the day cold (K7).
let todaySnapshot = null;

function readFriendCount() {
  try { return Math.max(0, Math.min(8, Number.parseInt(localStorage.getItem(FRIEND_COUNT_KEY), 10) || 0)); } catch { return 0; }
}

function rememberFriendCount(count) {
  try { localStorage.setItem(FRIEND_COUNT_KEY, String(count)); } catch { /* unavailable */ }
}

function dayTargetIds() {
  return orderedResults().map((entry, slot) => entry.target?.id ?? session[slot]?.id ?? `slot:${slot}`);
}

function ownStandingsEntry() {
  return {
    displayName: 'You', seal: { initials: ownDrawSealInitials() || 'Y' },
    total: results.reduce((sum, result) => sum + result.score.total, 0),
    rounds: orderedResults().map((entry) => ({ slot: Number(entry.slot), targetId: entry.target?.id, total: entry.score.total })),
  };
}

// Your five sketches as the column heads: your drawing in your ink over the
// faint true outline, one above each round column.
function mountBoardHead() {
  const ink = drawInkColor();
  mountDrawBoardHead({
    host: ui.standingsCols,
    columns: orderedResults().map((entry) => ({
      slot: Number(entry.slot), name: entry.target?.name || '', svg: drawingThumbSvg(entry.target, entry.points, ink, 28),
    })),
    onPick: ({ slot }) => openGlobe({ slot }),
  });
}

// Paints the board rows (and the notes around them) from a friends payload.
// `failed` is the failure state: your own row stays, with a retry note.
function paintBoard(friends, { animateNew = false, failed = false } = {}) {
  const targetIds = dayTargetIds();
  const date = dailySession?.date;
  const rows = drawStandingsRows({ own: ownStandingsEntry(), friends: friends || [], targets: targetIds });
  const you = rows.find((row) => row.you);
  const others = rows.length - 1;
  const signedIn = isSignedIn();
  ui.standingsRank.textContent = others > 0 ? rankText(you?.rank, rows.length) : '';
  ui.standingsCount.textContent = others > 0 ? `${others} played${dailySession?.dateWord ? '' : ' today'}` : '';
  const hadRows = ui.standingsList.children.length;
  mountDrawStandings({
    host: ui.standingsList, rows, ownInk: drawInkColor(), cap: BOARD_CAP, expanded: boardExpanded,
    onPick: openGlobeAt, onExpand: () => { boardExpanded = true; paintBoard(friends, { failed }); },
  });
  if (animateNew && hadRows && ui.standingsList.children.length > hadRows) {
    [...ui.standingsList.children].slice(hadRows).forEach((li) => li.classList.add('is-new'));
  }
  ui.standingsCols.hidden = false;
  // KS1: nobody else to compare with. Your own row stays above a quiet note,
  // never a one-row victory.
  ui.standingsSignedOut.hidden = true;
  ui.standingsEmpty.hidden = true;
  ui.standingsEmpty.replaceChildren();
  if (!signedIn) {
    ui.standingsSignedOut.textContent = "Friends can't see this score until you sign in: queued scores send automatically once you do.";
    ui.standingsSignedOut.hidden = false;
  } else if (failed) {
    ui.standingsEmpty.textContent = 'Could not load friends. Close this and open it again to retry.';
    ui.standingsEmpty.hidden = false;
  } else if (!others) {
    ui.standingsEmpty.textContent = dailySession?.dateWord ? 'No friends played that day.' : 'No friends have finished Sketch yet.';
    if (!dailySession?.dateWord) {
      const invite = Object.assign(document.createElement('button'), { type: 'button', className: 'text-button draw-friends-invite', textContent: 'Invite friends' });
      invite.addEventListener('click', () => dailySession?.onInvite?.());
      ui.standingsEmpty.append(' ', invite);
    }
    ui.standingsEmpty.hidden = false;
  }
  ui.standingsCaption.hidden = !others;
  if (!failed && friends && date) {
    rememberFriendCount(others);
    // The standings have painted: warm every friend round for all five slots,
    // so each round view opens with the drawings present (K10, K11).
    prefetchFriendRounds({ date, friends, targets: targetIds }).catch(() => {});
  }
}

function paintGhostBoard() {
  const count = readFriendCount();
  ui.standingsRank.textContent = '';
  ui.standingsCount.textContent = '';
  ui.standingsCaption.hidden = true;
  ui.standingsEmpty.hidden = true;
  ui.standingsSignedOut.hidden = true;
  ui.standingsList.replaceChildren(...ghostBoardRows(Math.min(count + 1, BOARD_CAP)));
}

// One load per results screen: the cache paints first and synchronously, the
// fetch only revalidates (K1, K2). With no cache the ghost rows are already on
// screen before the first await. A failed fetch keeps whatever painted, and
// shows the retry note only when nothing did.
function renderStandings() {
  const epoch = standingsEpoch;
  const date = dailySession?.date;
  mountBoardHead();
  const cached = cachedDayFriends(date);
  if (cached) paintBoard(cached);
  else paintGhostBoard();
  const fresh = cached && dailySession?.refreshFriends ? dailySession.refreshFriends() : dailySession?.friendDaySummaries?.();
  dayFriendsPromise = Promise.resolve(fresh);
  dayFriendsPromise.then((friends) => {
    if (epoch !== standingsEpoch || !dailySession || ui.standings.hidden) return;
    rememberDayFriends(date, friends || []);
    paintBoard(friends || [], { animateNew: Boolean(cached) });
  }).catch(() => {
    if (epoch !== standingsEpoch || ui.standings.hidden) return;
    if (!cached) paintBoard(null, { failed: true });
  });
}

// The sheet's own first paint: everything that needs no network.
function paintStandingsSheet(total) {
  const date = dailySession?.date;
  const past = Boolean(dailySession?.dateWord);
  ui.standingsEyebrow.textContent = `Sketch · ${eyebrowDate(date)}`;
  ui.standingsTotal.textContent = total.toLocaleString();
  ui.standingsStreak.textContent = past ? '' : streakText();
  ui.standingsRank.textContent = '';
  // "‹ Today" lives in the fixed header row beside the close ×.
  ui.standingsBack.hidden = !(past && (todaySnapshot || dailySession?.onLeave));
  ui.shareStatus.textContent = '';
  ui.share.textContent = 'Share result';
  boardExpanded = false;
}

// The XP slot: 40 px from first paint. It paints from the cached profile and
// the persisted award, then fills in place when the fresh profile lands.
function syncStandingsXp(epoch) {
  const line = ui.standingsXp;
  const date = dailySession?.date;
  if (!dailySession || dailySession.dateWord || !isSignedIn()) { line.hidden = true; return; }
  line.hidden = false;
  paintXpSlot(line, cachedOwnProfile(), sketchProgressionAwardFor(date), ui.standingsCard);
  progression().then((profile) => {
    if (epoch !== standingsEpoch) return;
    if (!profile) { if (!cachedOwnProfile()) line.hidden = true; return; }
    const award = sketchProgressionAwardFor(date);
    const toggle = paintXpSlot(line, profile, award, ui.standingsCard);
    queueSketchLevelUp(epoch, award, profile, toggle);
  }).catch(() => { if (epoch === standingsEpoch && !cachedOwnProfile()) line.hidden = true; });
}

// Yesterday, one line in a slot reserved at 44 px. Its fetch starts with the
// results paint, next to the friends fetch and not behind it (K3). Once it has
// painted, yesterday exists, so its session and friends are warmed for the tap.
function syncYesterdayLine(epoch) {
  const host = ui.standingsYesterday;
  const date = dailySession?.date;
  if (!date || dailySession.dateWord || !isSignedIn()) { host.dataset.state = 'none'; return; }
  host.dataset.state = 'loading';
  loadYesterdayLine(host, date, openYesterdaySketch, { keepOnMiss: true, game: 'sketch' }).then((out) => {
    if (epoch !== standingsEpoch || !out.shown) return;
    yesterdayPrefetchImpl?.(yesterdayKey(date));
  }).catch(() => {});
}

// The Yesterday line's tap: yesterday's standings and round review, through
// the same review screens as today's. Today's session is held first, so
// "‹ Today" restores it in place (K7). Resolves false when yesterday cannot
// be opened, so the line can say so. The opener itself is registered by
// daily-split (setYesterdaySketchImpl): the session modules import draw-mode,
// so draw-mode importing them back would form a cycle the deploy-time version
// settler cannot version.
let yesterdaySketchImpl = null;
let yesterdayPrefetchImpl = null;
export function setYesterdaySketchImpl(fn, prefetch = null) { yesterdaySketchImpl = fn; yesterdayPrefetchImpl = prefetch; }

async function openYesterdaySketch() {
  const date = dailySession?.date;
  if (!date || !yesterdaySketchImpl) return false;
  const snapshot = dailySession.dateWord ? todaySnapshot : { dailySession, session, results, round };
  try {
    todaySnapshot = snapshot;
    const opened = await yesterdaySketchImpl({ date: yesterdayKey(date), targets: await getDrawPool() });
    if (!opened && dailySession === snapshot?.dailySession) todaySnapshot = null;
    return opened;
  } catch {
    if (dailySession === snapshot?.dailySession) todaySnapshot = null;
    return false;
  }
}

// "‹ Today": restore the held session and repaint it from the cache. The
// friends revalidate behind it. With nothing held (a review opened some other
// way) the review's own onLeave runs.
function leaveYesterday() {
  const held = todaySnapshot;
  if (held) {
    todaySnapshot = null;
    dailySession = held.dailySession; session = held.session; results = held.results; round = held.round;
    showResults();
    return;
  }
  dailySession?.onLeave?.();
}

// The dock's secondary button enters the globe view on round 1 with You showing
// (the mockup). A column head enters it at that round, everyone's drawings; a
// score enters it at that round with that player selected.
function openGlobe({ slot = 0, friendId = null } = {}) {
  ui.standings.hidden = true;
  ui.head.hidden = false;
  ui.globeView.hidden = false;
  pendingPick = friendId ? { slot: Number(slot), friendId } : null;
  showResultRound(Number(slot));
}

function openGlobeAt({ slot, friendId }) {
  openGlobe({ slot, friendId });
}

// Back to the standings: the globe view is a step inside the results, not a
// place of its own, so the same back affordance the flow uses returns here.
// The board repaints from the cache in the same frame, then revalidates.
function showStandings() {
  resultsSlot = null;
  pendingPick = null;
  roundFriendsGeneration++;
  roundFriendsWidget?.destroy();
  roundFriendsWidget = null;
  ui.resultRoundFriends.replaceChildren();
  ui.globeView.hidden = true;
  ui.head.hidden = true;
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
  // The chips mount from the round summaries alone (K9). /v1/friends only
  // orders the drawing layers, so it never gates the strip: when it lands, the
  // layers repaint in the new order and no box or camera moves.
  const topFriends = Promise.resolve(loadTopFriends()).catch(() => null);
  Promise.resolve(dailySession.friendRoundSummaries?.(slot)).then((friends) => {
    if (generation !== roundFriendsGeneration || !isShowingRound(slot)) return; // the player moved on before friends arrived
    if (Array.isArray(friends)) rememberDayFriends(dailySession.date, friends);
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
    const widget = roundFriendsWidget;
    Promise.resolve(topFriends).then(() => { if (widget === roundFriendsWidget) widget.repaint?.(); }).catch(() => {});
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
  if (practiceActive) {
    // Nothing is recorded: no results entry, no onRound, no saveAttempt, no
    // friends, no best. Next goes on to the real round 1.
    renderRoundScores(score);
    ui.practiceNote.hidden = false;
    ui.reveal.classList.remove('waiting'); ui.next.textContent = "Start today's Sketch";
    return;
  }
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
  ui.practiceNote.hidden = true;
  const path = document.getElementById('draw-path'); path.classList.add('submitted');
  path.style.fill = `${drawInkColor()}47`;
  resetRevealCard();
  ui.reveal.hidden = false; ui.reveal.classList.add('waiting');
  ui.revealName.textContent = target.name;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const plan = drawRevealPlan(target, stroke.vectors, 4, reducedMotion);
  // The practice shape is scored with no date, like Practice's own rounds.
  const score = practiceActive ? scoreDrawing(stroke.vectors, target, {})
    : scoreDrawing(stroke.vectors, target, { date: dailySession?.date });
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

// The Daily's results open on the standings sheet (Mockup B, Sean
// 2026-12-25): every completed player ranked by total on a flat board, each
// score tappable into the globe view. The globe view (MOCKUP-RESULTS.html) is
// one tap away behind the dock's secondary button or any column head, with a
// back affordance to the standings. Reached at the end of a day and when a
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
  const epoch = ++standingsEpoch;
  settledAt = performance.now() + SETTLE_MS;
  ui.results.querySelector('.level-up-overlay')?.remove();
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
    ui.head.hidden = false;
    ui.globeView.hidden = false;
    ui.globeBack.hidden = true;
    ui.allRounds.hidden = false;
    // Open on the last round played, as always.
    showResultRound(Number(results.at(-1)?.slot ?? 0));
    return;
  }
  // Open on the standings sheet: the first screen after finishing or
  // reopening. Everything above the fold paints now, from what is held; the
  // friends, Yesterday and XP fetches start together and fill their reserved
  // slots in place. A failed summary fetch never reads as "no friends".
  ui.globeView.hidden = true;
  ui.head.hidden = true;
  ui.standings.hidden = false;
  ui.globeBack.hidden = false;
  ui.allRounds.hidden = true;
  paintStandingsSheet(total);
  renderStandings();
  syncYesterdayLine(epoch);
  syncStandingsXp(epoch);
  tickSketchCountdown();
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
  // On the Daily every exit continues into round 1: closing must never
  // strand the player on a blank screen.
  if (explainerEntry === 'daily' && dailySession) { nextRound(); return; }
  ui.entry.focus();
}

function startFromExplainer() {
  if (explainerEntry === 'daily' && dailySession) { ui.explainer.hidden = true; nextRound(); return; }
  beginDrawSession();
}

// The card is shared; the buttons differ by entry. Practice: "Start drawing"
// and no offer. Daily: "Start today's Sketch" plus the practice shape offer.
function openDrawExplainer(entry) {
  explainerEntry = entry;
  const daily = entry === 'daily';
  ui.explainerStart.textContent = daily ? "Start today's Sketch" : 'Start drawing';
  ui.explainerPractice.hidden = !daily;
  markDrawExplainerSeen();
  ui.explainer.hidden = false;
  ui.explainerStart.focus();
}

// Optional and unscored: the normal interaction under a "Practice" header
// with Skip, then the normal reveal; nothing is recorded anywhere.
function startPracticeShape() {
  const target = practiceTarget(pools.get('main') || pool, session);
  ui.explainer.hidden = true;
  if (!target || !dailySession) { nextRound(); return; }
  practiceActive = true;
  host.clearReveal(); ui.reveal.hidden = true; ui.results.hidden = true;
  host.hideScreens();
  beginDrawInteraction({
    clue: target.name, clueNote: target.clueNote || (target.source === 'country' ? 'main landmass only' : ''),
    label: 'Practice', onSkip: leavePractice, submit: (stroke) => reveal(target, stroke),
  });
}

// Skip, or Next on the practice reveal: nextRound clears the practice flag
// and goes on to the real round 1.
function leavePractice() { nextRound(); }

export function startDrawMode() {
  dailySession = null; resultsSlot = null; practiceActive = false;
  roundFriendsGeneration++; roundFriendsWidget?.destroy(); roundFriendsWidget = null;
  ui?.again && (ui.again.hidden = false);
  pool = pools.get('main') || [];
  if (pool.length < 5) return;
  if (shouldShowDrawExplainer()) {
    openDrawExplainer('practice');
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

// "Next game in" at the foot of the sheet, in the page flow under the board
// (never in the dock), as on Pin.
function tickSketchCountdown() {
  if (!ui?.nextGameTime || ui.standings.hidden || ui.results.hidden) return;
  const now = new Date();
  const seconds = Math.max(0, Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  ui.nextGameTime.textContent = `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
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
    head: document.querySelector('.draw-results-head'),
    standings: document.getElementById('draw-standings'), standingsCard: document.querySelector('#draw-standings .results-card'),
    standingsEyebrow: document.getElementById('draw-standings-eyebrow'), standingsTotal: document.getElementById('draw-standings-total'),
    standingsStreak: document.getElementById('draw-standings-streak'), standingsRank: document.getElementById('draw-standings-rank'),
    standingsXp: document.getElementById('draw-standings-xp'), standingsCount: document.getElementById('draw-standings-count'),
    standingsCols: document.getElementById('draw-standings-cols'), standingsSignedOut: document.getElementById('draw-standings-signedout'),
    standingsEmpty: document.getElementById('draw-standings-empty'), standingsCaption: document.getElementById('draw-standings-caption'),
    standingsYesterday: document.getElementById('draw-standings-yesterday'), shareStatus: document.getElementById('draw-share-status'),
    nextGameTime: document.getElementById('draw-next-game-time'),
    standingsList: document.getElementById('draw-standings-list'), sketches: document.getElementById('draw-standings-sketches'),
    globeView: document.getElementById('draw-globe-view'), globeBack: document.getElementById('draw-globe-back'), standingsBack: document.getElementById('draw-standings-back'),
    allRounds: document.getElementById('draw-all-rounds'), roundsSheet: document.getElementById('draw-rounds-sheet'), roundsTotal: document.getElementById('draw-rounds-total'), resultList: document.getElementById('draw-result-list'),
    explainer: document.getElementById('draw-explainer'), explainerStart: document.getElementById('draw-explainer-start'), explainerClose: document.getElementById('draw-explainer-close'), explainerScrim: document.getElementById('draw-explainer-scrim'),
    explainerPractice: document.getElementById('draw-explainer-practice'), practiceNote: document.getElementById('draw-practice-note'),
  };
  ui.entry.addEventListener('click', () => startDrawMode());
  ui.next.addEventListener('click', nextRound);
  // The gold button opens the globe view on round 1, You showing (the mockup);
  // the back pill returns to the standings without leaving the results.
  ui.sketches.addEventListener('click', () => openGlobe({ slot: 0 }));
  ui.globeBack.addEventListener('click', showStandings);
  // Back from a prior day's review to where the player was (today's standings).
  ui.standingsBack.addEventListener('click', leaveYesterday);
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
  // Share feedback goes to the status line inside Sketch's own dock (KS2),
  // and the button's "Copied" label settles back on its own.
  ui.share.addEventListener('click', async () => {
    if (!dailySession?.shareText) return;
    const label = ui.share.textContent;
    await shareResult(dailySession.shareText(results), ui.share, ui.shareStatus);
    if (ui.share.textContent !== label) setTimeout(() => { ui.share.textContent = label; ui.shareStatus.textContent = ''; }, 2400);
  });
  ui.explainerStart.addEventListener('click', startFromExplainer);
  ui.explainerPractice.addEventListener('click', startPracticeShape);
  ui.explainerClose.addEventListener('click', dismissDrawExplainer);
  ui.explainerScrim.addEventListener('click', dismissDrawExplainer);
  window.addEventListener('sketch-progression-award', () => {
    // Completion advanced the streak just before this event.
    if (dailySession && !ui.results.hidden && !dailySession.dateWord) {
      ui.resultBest.textContent = streakText();
      ui.standingsStreak.textContent = streakText();
    }
    const award = dailySession && sketchProgressionAwardFor(dailySession.date);
    if (!award || ui.results.hidden) return;
    ui.resultXp.hidden = false;
    ui.resultXp.textContent = `+${award.total} XP`;
    // The XP toggle fills in place and the level-up waits for the settle (K8).
    syncStandingsXp(standingsEpoch);
  });
  setInterval(tickSketchCountdown, 1000);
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
  practiceActive = false;
  ui.explainer.hidden = true;
  ui.again.hidden = true;
  if (shouldShowDailyExplainer({ firstDaily: hooks.firstDaily, rounds: results.length })) {
    host.hideScreens();
    openDrawExplainer('daily');
    return true;
  }
  nextRound();
  return true;
}
