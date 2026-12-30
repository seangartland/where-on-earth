// ---------------------------------------------------------------------------
// The Daily's screens (refactor Phase 5): today's game state and saves, the
// streak, the postcard summary, results and share text, the next-game
// countdown, and the post-game review on the globe. The daily set itself
// is dealt once by the server; this module reads the dealt day.
// initDailyGame(host) wires the play and share buttons; initDailyCountdown()
// and initReview() build their parts at the spots they always ran. The host
// supplies the globe and the passport pieces outside the modes layer.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { blankDaily, fetchCanonicalPinIds, settlePinDay } from './pin-canonical.js';
import { ACCOUNTS_ENABLED, DEG, GAME_KEY, EARN_NAMES, RECAP_FRIEND_PINS_KEY } from '../core/config.js';
import { cachedFriendPins, cachedOwnProfile, progression, progressionAwardFor } from '../account/friends.js';
import { friendTotals, rankLeaderboard, rankText } from '../game/friend-rows.js';
import { renderXpBar } from '../account/progression-view.mjs';
import { loadYesterdayLine } from '../game/dateline-view.js';
import { clamp, damp } from '../core/math.js';
import { state } from '../core/state.js';
import { readJSON, writeJSON, safeSetItem } from '../core/storage.js';
import { setThumb } from '../core/dom.js';
import { formatKm, displayedKm, formatShortDailyDate, localDateKey, localYesterday, flagForLocation, PIN_SHARE_LINE } from '../core/format.js';
import { datelineHeader, eyebrowDate } from '../game/dateline.js';
import { buildPostcardCard } from '../meta/postcard-card.js';
import { placeBestLine } from '../game/place-best.js';
import { reviewEls, setReviewEls, getFriendLayer, reviewFacing, screenOf, _rv, reviewDay, setReviewDay, isPastReview } from '../game/review-shared.js';

export { reviewEls } from '../game/review-shared.js';
import { gameEls, hideScreens, showRound, revealGuess } from '../game/round.js';
import { isScoringBullseye } from '../game/scoring.js';
import { showAnswerOutlines } from '../globe/reveal.js';
import { shareResult } from '../game/share.js';
import { survival } from './survival.js';
import { borders } from './tap-country.js';
import { expeditionRun } from './expeditions.js';
import { endless } from './endless.js';
import { isSignedIn } from '../account/session.js';
import { bannerId } from '../account/banners.js';
import { launchDailySketch, refreshDailySplit } from './daily-split.js';
import { finishStreakForDate, streakText } from './daily-streak.js';
import { TRUTH_COLOR, SEAL_DISC_COLORS, contrastTextColor } from '../account/seal-palette.js';
import { drawInkColor } from '../game/draw-ink.js';

let applyCardTier, passportEntryFor, bindPostcard, recordHistory, syncPassport, clearReveal, Pin;
let makeOwnBadgeTexture, ownBadgeKind, ANSWER_COLOR, latLngToVec3, routeAxis, routeRadius, globe, camera, frameRevealPoints, frameAnswerCenteredRevealPoints;
let safeStrip;
let nextGame;
let nextGameLabel;
let nextGameTime;
let nextGameSub;
let countdownDay;
let reviewRounds;

// The friends overlay, for a signed-in accounts build only; null otherwise.
function loadFriendLayer() {
  if (!ACCOUNTS_ENABLED) return Promise.resolve(null);
  return import('../account/session.js')
    .then(({ isSignedIn }) => (isSignedIn() ? import('./daily-friends.js') : null))
    .catch(() => null);
}

export function saveDaily() {
  writeJSON(GAME_KEY, state.daily);
}

let dailyReady = Promise.resolve();
let dailySettling = false;

function selectDaily() {
  state.selected = state.daily.ids.map((id) => state.locations.find((item) => item.id === id));
}

// Settles the date against the server's dealt row (see settlePinDay for the rules).
async function settleDaily(date) {
  let ids = null;
  let failed = false;
  try { ids = await fetchCanonicalPinIds(date); } catch { failed = true; }
  dailySettling = false;
  if (state.daily?.date !== date) return;
  state.daily = settlePinDay(state.daily, date, ids, state.locations, failed);
  if (!state.daily.unavailable && state.daily.ids.length === 5) saveDaily();
  selectDaily();
  try { syncDailyButton(); refreshDailySplit(); } catch { /* the home screen is not built yet */ }
}

// Sync part: restore today's saved record so the screen has something to show at
// once. The async part (the returned promise) asks the server which five today is.
export function loadDaily() {
  const date = localDateKey();
  const saved = readJSON(GAME_KEY);
  state.daily = saved && saved.date === date && Array.isArray(saved.ids) ? saved : blankDaily(date);
  state.daily.round = clamp(Number(state.daily.round) || 0, 0, 4);
  state.daily.results = Array.isArray(state.daily.results) ? state.daily.results.slice(0, 5) : [];
  selectDaily();
  dailySettling = true;
  dailyReady = settleDaily(date);
  return dailyReady;
}

// True while there are no five to play yet: waits for the settle, or reports why not.
function dailyPending() {
  if (state.daily.ids.length === 5 && state.selected.length === 5 && state.selected.every(Boolean)) return false;
  if (dailySettling) dailyReady.then(() => { if (state.daily.ids.length === 5) startGame(); });
  else { window.__showErr?.(`PIN: ${state.daily.unavailable || 'unavailable'}. Tap Daily to retry.`); loadDaily(); }
  return true;
}

export { streakText };

export function finishStreak() {
  return finishStreakForDate(state.daily.date);
}


export function postcardDistance(result) {
  const distance = Number.isFinite(result.distanceExact) ? result.distanceExact : result.distance;
  return formatKm(displayedKm(distance));
}

export function postcardSummaryCard(result, item) {
  const outcome = result.postcard;
  if (!outcome || !['new', 'upgrade', 'visited'].includes(outcome.kind)) return null;
  const distanceText = postcardDistance(result);
  const tier = outcome.tier ?? 0;
  const card = buildPostcardCard(item, {
    earned: tier,
    earnName: EARN_NAMES[tier],
    meta: `${outcome.kind === 'upgrade' ? 'Upgraded' : outcome.kind === 'visited' ? 'Visited' : 'New'} • ${distanceText}`,
  }, { flagForLocation, applyCardTier });
  card.classList.add('postcard-summary-entry');
  const scoreValue = result.score;
  if (scoreValue != null) {
    const score = document.createElement('span');
    score.className = 'postcard-summary-score';
    score.textContent = scoreValue.toLocaleString();
    card.append(score);
  }
  const name = card.querySelector('.pp-name');
  const entry = passportEntryFor(item);
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-haspopup', 'dialog');
  card.setAttribute('aria-label', `Open postcard: ${name.textContent}`);
  bindPostcard(card, entry);
  return card;
}

export function shareScore(base) {
  return base >= 1000 ? '1K' : String(base);
}

export function shareText() {
  const total = state.daily.results.reduce((sum, result) => sum + result.score, 0);
  const scores = state.daily.results.map((result) => shareScore(result.score));
  return `I scored ${total.toLocaleString()} on\n${PIN_SHARE_LINE}\n\n${scores.join(' | ')}`;
}

export function postcardSummaryOutcomes() {
  return state.daily.results
    .map((result, index) => ({ result, item: state.selected[index] }))
    .filter(({ result }) => ['new', 'upgrade', 'visited'].includes(result.postcard?.kind));
}

// Survival and Expeditions are unscored, so they have no daily.results to read
// back. Their new and upgraded postcards are collected here as rounds are played.
export const runHaul = [];

// Show the run's haul before moving on, then forget it so it can't show twice.
// A note (a finished weekly expedition) shows the summary even with no haul.
export function showRunHaul(next, nextLabel, note = '') {
  showPostcardSummary(runHaul.splice(0), next, nextLabel, note);
}

export function postcardSummaryCounts(outcomes) {
  return outcomes.reduce((counts, { result }) => {
    counts[result.postcard.kind] += 1;
    return counts;
  }, { new: 0, upgrade: 0, visited: 0 });
}

export let postcardSummaryNext = showResults;

export function showPostcardSummary(outcomes = postcardSummaryOutcomes(), next = showResults, nextLabel = 'Continue to results', note = '') {
  if (!outcomes.length && !note) return next();
  postcardSummaryNext = next;
  gameEls.postcardSummaryContinue.textContent = nextLabel;
  clearReveal();
  hideScreens();
  state.gameMode = 'postcard-summary';
  window.__canGuess = false;
  gameEls.postcardSummaryScreen.hidden = false;
  document.body.classList.add('game-results');
  const { new: newCount, upgrade: upgradeCount, visited: visitedCount } = postcardSummaryCounts(outcomes);
  const segments = [
    newCount ? `${newCount} new postcard${newCount === 1 ? '' : 's'}` : '',
    upgradeCount ? `${upgradeCount} upgraded` : '',
    visitedCount ? `${visitedCount} first visit${visitedCount === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  const lede = segments.length > 1 ? `${segments.slice(0, -1).join(', ')} and ${segments[segments.length - 1]}` : segments[0] || 'No new postcards';
  gameEls.postcardSummaryLede.textContent = `${note ? `${note} ` : ''}${lede}.`;
  gameEls.breakdown.hidden = outcomes.length === 0;
  gameEls.breakdown.replaceChildren(...outcomes.map(({ result, item }) => postcardSummaryCard(result, item)));
  const countLabel = (count, label) => {
    if (!count) return null;
    const el = document.createElement('span');
    const number = document.createElement('b');
    number.textContent = count;
    el.append(number, ` ${label}`);
    return el;
  };
  const counts = [countLabel(newCount, 'new'), countLabel(upgradeCount, 'upgraded'), countLabel(visitedCount, 'visited')].filter(Boolean);
  gameEls.postcardSummaryCounts.replaceChildren(...counts.flatMap((count, index) => index ? [Object.assign(document.createElement('span'), { className: 'postcard-summary-separator', textContent: '·' }), count] : [count]));
  const postmark = document.createElement('span');
  postmark.className = 'postcard-summary-postmark';
  postmark.setAttribute('aria-hidden', 'true');
  postmark.textContent = new Date(`${state.daily.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
  gameEls.breakdown.append(gameEls.postcardSummaryCounts, postmark);
  filePostcardsAway(outcomes);
}

// Earned cards file away into the Passport tally: a mini postcard lifts off
// each new or upgraded row and shrinks into the counts stamp, staggered.
// Settings can turn it off (state.postcardAnim); reduced motion skips it too.
// The stagger is gated on the photos (P1 in REPORT-POSTGAME-LOADING.md): each
// card's photo gets up to 350 ms to decode before the flights start, and a
// card whose photo is not ready by then flies as a stamp-and-name card with
// no photo frame, never as a blank frame.
function filePostcardsAway(outcomes) {
  if (!state.postcardAnim) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const target = gameEls.postcardSummaryCounts?.getBoundingClientRect();
  if (!target || !target.width) return;
  const entries = [...gameEls.breakdown.children];
  const flights = [];
  outcomes.forEach(({ result, item }, i) => {
    const kind = result?.postcard?.kind;
    if (kind !== 'new' && kind !== 'upgrade') return;
    const row = entries[i];
    if (!row || !item?.image) return;
    const r = row.getBoundingClientRect();
    if (!r.width) return;
    const card = document.createElement('div');
    card.className = 'filing-card';
    const img = Object.assign(document.createElement('img'), { src: item.image, alt: '' });
    const name = Object.assign(document.createElement('span'), { textContent: item.short || item.clue || '' });
    card.append(img, name);
    Object.assign(card.style, { left: `${r.left + 10}px`, top: `${r.top - 6}px` });
    document.body.append(card);
    flights.push({
      card, img, i,
      dx: target.left + target.width / 2 - (r.left + 70),
      dy: target.top + target.height / 2 - (r.top + 34),
    });
  });
  if (!flights.length) return;
  Promise.all(flights.map(async (flight) => {
    const decoded = await Promise.race([
      flight.img.decode().then(() => true, () => false),
      new Promise((resolve) => setTimeout(() => resolve(false), 350)),
    ]);
    if (!decoded) flight.img.remove();
  })).then(() => {
    for (const { card, dx, dy, i } of flights) {
      if (!card.isConnected) continue;
      const anim = card.animate([
        { transform: 'translate(0, 0) rotate(-3deg) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(2deg) scale(.12)`, opacity: .25 },
      ], { duration: 620, delay: 350 + i * 170, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' });
      anim.onfinish = () => card.remove();
      setTimeout(() => card.remove(), 350 + i * 170 + 900);
    }
  });
}

// A postcard outcome chip on a round row ("New postcard", "Upgraded"; a
// first visit reads "Visited" so every outcome kind keeps a way back to the
// summary). It replaces the Postcards pill: a tap reopens the postcard
// summary, which returns here.
const POSTCARD_CHIPS = { new: 'New postcard', upgrade: 'Upgraded', visited: 'Visited' };

export function openPostcardSummaryFromResults() {
  // Keep the established postcard-summary screen available after completion,
  // including on a day without a new card.
  showPostcardSummary(postcardSummaryOutcomes(), showResults, 'Back to results', 'Today’s postcard summary.');
}

function postcardChip(result) {
  const kind = result.postcard?.kind;
  const label = POSTCARD_CHIPS[kind];
  if (!label) return null;
  const chip = Object.assign(document.createElement('button'), { type: 'button', className: `results-card-chip is-${kind}`, textContent: label });
  chip.setAttribute('aria-label', `${label}: open the postcard summary`);
  chip.addEventListener('click', openPostcardSummaryFromResults);
  return chip;
}

// Bumped by every showResults; the async fills below check it so a late
// answer for an earlier visit to this screen never paints into the new one.
let resultsEpoch = 0;
// The level-up overlay waits for the screen to settle: this long after the
// results paint (and after the fresh profile is in), never during a reflow.
const RESULTS_SETTLE_MS = 600;
let resultsSettledAt = 0;
let yesterdayPending = Promise.resolve(false);
const FRIEND_COUNT_KEY = 'woe-results-friend-count';

export function showResults() {
  clearReveal();
  hideScreens();
  state.gameMode = 'results';
  window.__canGuess = false;
  gameEls.results.hidden = false;
  document.body.classList.add('game-results');
  state.daily.complete = true;
  saveDaily();
  const streak = finishStreak();
  recordHistory();
  const epoch = ++resultsEpoch;
  resultsSettledAt = performance.now() + RESULTS_SETTLE_MS;
  gameEls.results.querySelector('.level-up-overlay')?.remove();
  const total = state.daily.results.reduce((sum, result) => sum + result.score, 0);
  gameEls.total.textContent = total.toLocaleString();
  gameEls.resultEyebrow.textContent = `Pin · ${eyebrowDate(state.daily.date)}`;
  gameEls.resultStreak.textContent = `${streak} day streak`;
  gameEls.resultRank.textContent = '';
  gameEls.resultsKmTotal.textContent = `${formatKm(state.daily.results.reduce((sum, result) => sum + (Number(result.distance) || 0), 0))} off in total`;
  gameEls.resultsBreakdown.replaceChildren(...state.daily.results.map((result, i) => {
    const round = document.createElement('li');
    const number = document.createElement('b');
    const place = document.createElement('span');
    const metrics = document.createElement('span');
    const points = document.createElement('span');
    const distance = document.createElement('span');

    const item = state.selected[i];
    const city = item?.short || item?.clue || 'Unknown location';
    const country = item?.country || '';
    const flag = item ? flagForLocation(item) : '🌍';
    const roundScore = result.score;

    number.textContent = i + 1;
    place.className = 'place';
    const hasCountry = country && city.toLocaleLowerCase().includes(country.toLocaleLowerCase());
    place.textContent = `${city}${country && !hasCountry ? `, ${country}` : ''} ${flag}`;
    const chip = postcardChip(result);
    if (chip) place.append(chip);
    metrics.className = 'result-metrics';
    points.className = 'points';
    points.textContent = roundScore.toLocaleString();
    distance.className = 'distance';
    distance.textContent = formatKm(result.distance);
    metrics.append(points, distance);
    round.append(number, place, metrics);
    return round;
  }));
  tickCountdown();
  syncSignedOutNudge();
  // Everything below paints from what is already held (cached profile, award,
  // friend pins) and revalidates behind it. The three fetches run in parallel.
  syncYesterday(epoch);
  syncTravelerXp(epoch);
  syncFriendsToday(total, epoch);
}

// The XP slot. It is in the page at its final size from the first paint: the
// same toggle shape whether or not the profile or the award is known yet, so
// the answer changes its text and never its box.
function xpSlotMarkup(profile, award) {
  const rows = award ? [['Daily completed', award.base], ['Score bonus', award.score], ['Postcards earned', award.postcards], ['Bullseyes', award.bullseyes]].filter(([, amount], index) => index === 0 || amount) : [];
  const bar = profile
    ? renderXpBar(profile, { awarded: award, compact: true, seal: false })
    : '<div class="xp-bar xp-bar-compact"><div class="xp-bar-copy"><div class="xp-bar-track"><i class="xp-bar-fill" style="width:0%"></i></div></div></div>';
  const next = profile ? `Level ${profile.level} · ${profile.xpToNext} to Level ${profile.level + 1}` : '';
  return `<button type="button" class="xp-award-toggle${profile ? '' : ' is-ghost'}" data-award="${award ? 1 : 0}" aria-expanded="false" aria-label="${award ? 'Show XP award details' : 'XP award'}"${award ? '' : ' aria-disabled="true"'}><strong>${award ? `+${award.total} XP` : ''}</strong>${bar}<span class="xp-award-next">${next}</span><span class="xp-award-chevron" aria-hidden="true">⌄</span></button><div class="xp-award-breakdown" hidden>${rows.map(([label, amount]) => `<span>${label}<b>+${amount}</b></span>`).join('')}</div>`;
}

function paintXpSlot(line, profile, award) {
  const wasExpanded = line.querySelector('.xp-award-toggle')?.getAttribute('aria-expanded') === 'true';
  line.className = 'traveler-xp xp-award';
  line.innerHTML = xpSlotMarkup(profile, award);
  if (!line.dataset.wired) {
    line.dataset.wired = '1';
    line.addEventListener('click', (event) => {
      const toggle = event.target.closest?.('.xp-award-toggle');
      if (!toggle || toggle.dataset.award !== '1') return;
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', `${expanded ? 'Hide' : 'Show'} XP award details`);
      toggle.classList.toggle('is-expanded', expanded);
      line.querySelector('.xp-award-breakdown').hidden = !expanded;
    });
  }
  if (wasExpanded && award) {
    const toggle = line.querySelector('.xp-award-toggle');
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-label', 'Hide XP award details');
    toggle.classList.add('is-expanded');
    line.querySelector('.xp-award-breakdown').hidden = false;
  }
  if (profile) {
    const card = gameEls.results.querySelector('.results-card');
    if (card) card.dataset.callingCard = bannerId(profile.loadout?.cardId);
  }
  return line.querySelector('.xp-award-toggle');
}

// Opens the level-up overlay once the screen has settled, and only if this is
// still the same visit to the results screen.
function queueLevelUp(epoch, award, profile, returnFocus) {
  if (!(award?.levelAfter > award?.levelBefore)) return;
  const open = async () => {
    if (epoch !== resultsEpoch || state.gameMode !== 'results') return;
    const { showLevelUp } = await import('../account/level-up.js');
    if (epoch !== resultsEpoch || state.gameMode !== 'results') return;
    showLevelUp({ award, profile, mode: 'pin', date: state.daily?.date, host: gameEls.results, returnFocus });
  };
  setTimeout(open, Math.max(0, resultsSettledAt - performance.now()));
}

async function syncTravelerXp(epoch = resultsEpoch) {
  const line = document.getElementById('traveler-xp');
  if (!line) return;
  if (!ACCOUNTS_ENABLED || !isSignedIn()) { line.hidden = true; return; }
  const date = state.daily?.date;
  // First paint: the cached profile (loaded at boot) and the award the
  // submission already returned. Missing pieces leave the same box, emptier.
  line.hidden = false;
  paintXpSlot(line, cachedOwnProfile(), progressionAwardFor(date));
  try {
    const profile = await progression();
    if (epoch !== resultsEpoch) return;
    if (!profile) { if (!cachedOwnProfile()) line.hidden = true; return; }
    const award = progressionAwardFor(date);
    const toggle = paintXpSlot(line, profile, award);
    if (award) queueLevelUp(epoch, award, profile, toggle);
    else window.addEventListener('daily-progression-award', () => { if (epoch === resultsEpoch) syncTravelerXp(epoch); }, { once: true });
  } catch { if (epoch === resultsEpoch && !cachedOwnProfile()) line.hidden = true; }
}

// Yesterday, collapsed to one line. The fetch starts with the results paint,
// in parallel with the friends fill, and lands in a slot reserved by CSS.
// `refresh` (a return to the tab) keeps a painted line in place.
function syncYesterday(epoch, { refresh = false } = {}) {
  const host = gameEls.resultsYesterday;
  if (!host) return yesterdayPending;
  if (!ACCOUNTS_ENABLED || !isSignedIn()) {
    host.dataset.state = 'none';
    yesterdayPending = Promise.resolve(false);
    return yesterdayPending;
  }
  if (!refresh || host.dataset.state !== 'ready') host.dataset.state = 'loading';
  yesterdayPending = loadYesterdayLine(host, state.daily.date, openYesterdayReview, { keepOnMiss: true }).then((out) => out.shown, () => false);
  return yesterdayPending;
}

function readFriendCount() {
  try { return Math.max(0, Math.min(8, Number.parseInt(localStorage.getItem(FRIEND_COUNT_KEY), 10) || 0)); } catch { return 0; }
}

function rememberFriendCount(count) {
  try { localStorage.setItem(FRIEND_COUNT_KEY, String(count)); } catch { /* unavailable */ }
}

// One leaderboard row: rank, flat initial disc (no level ring), name, gap to
// you, total. Titles and levels are not drawn here. The identity is a button
// that opens the friend's profile (it fetches its own data on tap).
function friendRowKey(entry) { return entry.you ? 'you' : entry.friendId; }

function friendTotalRow(entry, total) {
  const li = document.createElement('li');
  li.className = `friend-total-row${entry.you ? ' you' : ''}`;
  li.dataset.key = friendRowKey(entry);
  const rk = Object.assign(document.createElement('span'), { className: 'ft-rank' });
  const identityButton = Object.assign(document.createElement('button'), { type: 'button', className: 'ft-identity', 'aria-label': `Open ${entry.name}'s profile` });
  const av = Object.assign(document.createElement('span'), { className: 'ft-av', textContent: entry.initial });
  const discColor = entry.you ? null : SEAL_DISC_COLORS[entry.seal?.disc];
  if (discColor) { av.style.background = discColor; av.style.color = contrastTextColor(discColor, '#ffffff', '#231a05'); }
  const nm = Object.assign(document.createElement('span'), { className: 'ft-name' });
  identityButton.append(av, nm);
  if (!entry.you) identityButton.addEventListener('click', async () => { const { openFriendProfile } = await import('../social/friend-profile.js'); openFriendProfile(entry.friendId, identityButton); });
  else { identityButton.disabled = true; identityButton.removeAttribute('aria-label'); }
  const dl = Object.assign(document.createElement('span'), { className: 'ft-delta' });
  const sc = Object.assign(document.createElement('span'), { className: 'ft-score' });
  li.append(rk, identityButton, dl, sc);
  fillFriendTotalRow(li, entry, total);
  return li;
}

// Numbers only: a row that is already there is updated, never rebuilt.
function fillFriendTotalRow(li, entry, total) {
  li.querySelector('.ft-rank').textContent = `${entry.rank}.`;
  li.querySelector('.ft-name').textContent = entry.you ? 'You' : entry.name;
  const gap = entry.total - total;
  li.querySelector('.ft-delta').textContent = entry.you ? '' : `${gap > 0 ? '+' : ''}${gap.toLocaleString()}`;
  li.querySelector('.ft-score').textContent = entry.total.toLocaleString();
}

function paintFriendBoard(list, ranked, total, { animateNew = false } = {}) {
  const keys = ranked.map(friendRowKey);
  const current = [...list.children].map((li) => li.dataset.key || '');
  if (keys.length === current.length && keys.every((key, i) => key === current[i])) {
    ranked.forEach((entry, i) => fillFriendTotalRow(list.children[i], entry, total));
    return;
  }
  const had = new Set(current);
  list.replaceChildren(...ranked.map((entry) => {
    const li = friendTotalRow(entry, total);
    if (animateNew && !had.has(friendRowKey(entry))) li.classList.add('is-new');
    return li;
  }));
}

// Ghost rows for a first visit with nothing cached: the real row markup, no
// text, as many as the last visit had, so the box is about the right size.
function paintGhostRows(list) {
  const count = readFriendCount();
  if (!count) return false;
  list.replaceChildren(...Array.from({ length: count + 1 }, () => {
    const li = document.createElement('li');
    li.className = 'friend-total-row is-ghost';
    li.setAttribute('aria-hidden', 'true');
    li.innerHTML = '<span class="ft-rank"></span><span class="ft-identity"><span class="ft-av"></span><span class="ft-name"></span></span><span class="ft-delta"></span><span class="ft-score"></span>';
    return li;
  }));
  return true;
}

// The Friends section on the results screen: a true leaderboard of today's
// totals (rankLeaderboard ranks the player by score alongside friends) so a
// player can find how friends did without opening the round-by-round review.
// Rows paint synchronously from the guess-response cache (cachedFriendPins);
// fetchFriendPins only revalidates, and updates numbers in place. Hidden
// unless signed in with at least one friend who played today.
async function syncFriendsToday(total, epoch = resultsEpoch) {
  const card = gameEls.results.querySelector('.friends-today');
  if (!card) return;
  const note = card.querySelector('.friends-today-signedout');
  const head = card.querySelector('.friends-today-head');
  const list = card.querySelector('.friends-today-list');
  const emptyLine = card.querySelector('.friends-today-empty');
  if (!ACCOUNTS_ENABLED || !isSignedIn()) {
    note.textContent = "Friends can't see this score until you sign in: queued scores send automatically once you do.";
    note.hidden = false;
    head.hidden = true;
    list.hidden = true;
    emptyLine.hidden = true;
    card.hidden = false;
    return;
  }
  note.hidden = true;
  emptyLine.hidden = true;
  const date = state.daily.date;
  const rounds = (state.daily.ids || []).map((locationId, i) => ({ locationId, answer: state.selected[i] }));
  const countEl = card.querySelector('.friends-today-count');
  const paint = (pins, { animateNew = false } = {}) => {
    const totals = pins ? friendTotals(pins, rounds, date) : [];
    if (!totals.length) return false;
    const ranked = rankLeaderboard(total, totals);
    const you = ranked.find((entry) => entry.you);
    head.hidden = false;
    list.hidden = false;
    emptyLine.hidden = true;
    countEl.textContent = `${totals.length} played today`;
    gameEls.resultRank.textContent = rankText(you.rank, ranked.length);
    paintFriendBoard(list, ranked, total, { animateNew });
    card.hidden = false;
    return true;
  };
  // 1. Synchronous: the cache already holds every round's friends.
  let painted = false;
  try { painted = paint(cachedFriendPins(date)); } catch { /* a bad cache entry: the revalidate below repaints */ }
  if (!painted && readFriendCount()) {
    head.hidden = false;
    list.hidden = false;
    countEl.textContent = '';
    paintGhostRows(list);
    card.hidden = false;
  }
  // 2. Revalidate behind it. A failed fetch falls back to the same cache.
  try {
    const { fetchFriendPins } = await import('../account/friends.js');
    const pins = await fetchFriendPins(date);
    if (epoch !== resultsEpoch) return;
    if (paint(pins, { animateNew: painted })) {
      rememberFriendCount(friendTotals(pins, rounds, date).length);
      return;
    }
    // Nobody else has played today. If yesterday has an entry the section
    // shows with a quiet line in today's place; otherwise it stays away.
    rememberFriendCount(0);
    gameEls.resultRank.textContent = '';
    if (!(await yesterdayPending)) { if (epoch === resultsEpoch) card.hidden = true; return; }
    if (epoch !== resultsEpoch) return;
    countEl.textContent = '';
    list.replaceChildren();
    list.hidden = true;
    emptyLine.textContent = `No friends on ${formatShortDailyDate(date)} yet.`;
    emptyLine.hidden = false;
    head.hidden = false;
    card.hidden = false;
  } catch { if (epoch === resultsEpoch && !painted) card.hidden = true; }
}

// A return to the tab on the results screen: friends may have played or
// accepted since. Repaint from the cache, then revalidate; numbers change in
// place and a painted Yesterday line is left alone if its refetch fails.
function refreshResultsInPlace() {
  if (state.gameMode !== 'results' || gameEls.results.hidden || !state.daily?.results) return;
  const total = state.daily.results.reduce((sum, result) => sum + result.score, 0);
  syncYesterday(resultsEpoch, { refresh: true });
  syncFriendsToday(total, resultsEpoch);
}

function syncSignedOutNudge() {
  const existing = gameEls.results.querySelector('.friend-nudge-results');
  if (isSignedIn() || nudgeDismissals('woe-nudge-results-dismissed') >= 2) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const nudge = document.createElement('aside');
  nudge.className = 'friend-nudge friend-nudge-results';
  nudge.append(Object.assign(document.createElement('span'), { textContent: 'You played signed out, so these pins were not saved.' }));
  const addFriends = Object.assign(document.createElement('button'), { type: 'button', className: 'text-button', textContent: 'Add friends to compare guesses' });
  addFriends.addEventListener('click', async () => {
    const { openFriendsHome } = await import('../social/friends-page.js');
    openFriendsHome();
  });
  const dismiss = Object.assign(document.createElement('button'), { type: 'button', className: 'friend-nudge-dismiss', textContent: '×' });
  dismiss.setAttribute('aria-label', 'Dismiss account reminder');
  dismiss.addEventListener('click', () => {
    saveNudgeDismissal('woe-nudge-results-dismissed');
    nudge.remove();
  });
  nudge.append(addFriends, dismiss);
  // Part of the first paint (showResults runs this synchronously), above the
  // dock and below the rounds; never between the player and the action bar.
  gameEls.results.querySelector('.round-breakdown').after(nudge);
}

function nudgeDismissals(key) {
  try { return Math.max(0, Number.parseInt(localStorage.getItem(key), 10) || 0); } catch { return 0; }
}

function saveNudgeDismissal(key) {
  try { localStorage.setItem(key, String(nudgeDismissals(key) + 1)); } catch { /* unavailable */ }
}

export function syncDailyButton() {
  const played = state.daily && state.daily.complete && state.daily.date === localDateKey();
  const isRecsHome = document.body.classList.contains('home-recs');
  const desc = gameEls.play.querySelector('.mode-desc');
  if (isRecsHome) {
    desc.textContent = 'Pin and Sketch';
    gameEls.play.classList.remove('daily-done');
  } else if (played) {
    // A played Daily is a slim, quiet row; the gold primary treatment moves
    // to Packs when a pack can be opened (syncPackButton drives .is-gold).
    gameEls.play.querySelector('.mode-name').textContent = 'Daily';
    desc.textContent = ['Done today', streakText()].filter(Boolean).join(' · ');
    gameEls.play.classList.add('daily-done');
  } else {
    gameEls.play.querySelector('.mode-name').textContent = 'Daily';
    desc.textContent = gameEls.play.disabled ? 'Loading…' : ['Not played yet', streakText()].filter(Boolean).join(' · ');
    gameEls.play.classList.remove('daily-done');
  }
  gameEls.play.classList.toggle('played', Boolean(played));
}

export function startGame() {
  borders.active = false;
  expeditionRun.active = false;
  survival.active = false;
  endless.active = false;
  if (state.daily.date !== localDateKey()) loadDaily(); // page left open past local midnight
  if (dailyPending()) return;
  if (state.daily.complete && state.daily.results.length === 5) showResults();
  else if (state.daily.results[state.daily.round]) {
    showRound();
    revealGuess(state.daily.results[state.daily.round].guess, true);
  } else showRound();
}

// Deep links (/pin, /sketch, ?intent=) go straight to the game: there is
// no Daily middle screen anymore.
export async function openDailyIntent(intent) {
  if (intent === 'pin') startGame();
  else if (intent === 'sketch') await launchDailySketch();
}

// ---------------------------------------------------------------------------
// Next-daily countdown: one game per day, shown on the results and review
// screens in place of a replay
// ---------------------------------------------------------------------------
let reviewCountdown = null; // set once the review bar exists

export function msToMidnight(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
}

export function formatCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

// Back to the start screen with today's fresh daily loaded.
export function openNewDaily() {
  borders.active = false;
  survival.active = false;
  endless.active = false;
  loadDaily();
  refreshDailySplit();
  clearReveal();
  hideScreens();
  state.gameMode = 'start';
  gameEls.start.hidden = false;
  gameEls.startStreak.textContent = streakText();
  syncPassport();
  document.body.className = 'game-start';
  window.__canGuess = false;
}

export function tickCountdown() {
  const today = localDateKey();
  const rolled = today !== countdownDay;
  countdownDay = today;
  if (!state.daily) return;
  // Midnight passed while idle on a finished or not-yet-started daily: refresh.
  // Mid-round and endless play are left alone; startGame() catches up later.
  if (rolled && !endless.active && ['start', 'results', 'review'].includes(state.gameMode)) {
    openNewDaily();
    return;
  }
  // Finished yesterday's game after midnight: today's is already waiting.
  const ready = state.daily.date !== today;
  const time = ready ? 'New game ready' : formatCountdown(msToMidnight());
  nextGame.classList.toggle('ready', ready);
  nextGameLabel.hidden = ready;
  nextGameTime.textContent = ready ? 'Play today’s game →' : time;
  nextGameSub.textContent = ready ? 'Five new places are waiting' : '';
  nextGameSub.hidden = !ready;
  if (reviewCountdown) {
    reviewCountdown.classList.toggle('ready', ready);
    reviewCountdown.textContent = ready ? 'Play today →' : `Next ${time}`;
  }
}

// ---------------------------------------------------------------------------
// Post-game review: the selected round is complete, while the other answers
// stay as quiet geographic context for the pager.
// ---------------------------------------------------------------------------
const REVIEW_PIN_SCALE = 0.78; // a little smaller than in play, to match the reveal's framing
const REVIEW_DIM = 0.25;
const REVIEW_CONTEXT_SCALE = 0.56;
const REVIEW_PIN_HIT = 34; // css px, generous for fingers
const REVIEW_LINE_HIT = 20;

let reviewOpen = -1;
// Where a prior day's review hands back to when it is closed (set by
// enterPastReview, dropped with the past day in hideReviewVisuals).
let pastReturn = null;

// Drops the selected round's guess/answer pins and route. The remaining
// answers stay small and quiet; their guesses and routes leave immediately.
function showRoundVisuals(i) {
  const r = reviewRounds[i];
  const day = reviewDay();
  const result = day.results[i];
  const a = latLngToVec3(result.guess.lat, result.guess.lng);
  const b = latLngToVec3(day.selected[i].lat, day.selected[i].lng);
  const angle = a.angleTo(b);
  const axis = routeAxis(a, b);
  const count = Math.max(16, Math.ceil(angle / DEG));
  r.points = [];
  for (let k = 0; k <= count; k++) {
    // a hair above the surface at the ends so the depth test can't eat them
    const lift = Math.max(routeRadius(angle, k / count), 1.002);
    r.points.push(a.clone().applyAxisAngle(axis, (k / count) * angle).multiplyScalar(lift));
  }
  r.line.geometry.dispose();
  r.line.geometry = new LineGeometry().setPositions(r.points.flatMap((p) => p.toArray()));
  r.line.computeLineDistances();
  r.line.visible = true;
  r.a = a;
  r.b = b;
  r.guess.dim = r.guess.dimNow = 1;
  r.answer.dim = r.answer.dimNow = 1;
  if (r.answer.badge) r.answer.badge.visible = true;
  r.guess.scoredBullseye = isScoringBullseye(result.distanceExact ?? result.distance);
  r.guess.drop(a);
  r.answer.drop(b);
  r.answer.t = -0.06; // the answer lands a hair after the guess
  reviewRounds.forEach((other, j) => {
    if (j === i) return;
    other.b = latLngToVec3(day.selected[j].lat, day.selected[j].lng);
    other.guess.release();
    other.guess.root.visible = false;
    other.answer.drop(other.b);
    other.answer.t = 1; // context pins should already be settled
    other.answer.dim = REVIEW_DIM;
    if (other.answer.badge) other.answer.badge.visible = false;
    other.line.visible = false;
  });
}

export function hideReviewVisuals() {
  reviewOpen = -1;
  setReviewDay(null); // every way out of a review (clearReveal) drops a prior day's record
  pastReturn = null;
  getFriendLayer()?.clear();
  for (const r of reviewRounds) {
    r.guess.release();
    r.answer.release();
    r.line.visible = false;
  }
}

// Per-frame review update, called from the host loop: animates the selected
// pair and keeps the other answers small, dim and quiet at the limb.
export function updateReview(dt, scale) {
  for (let i = 0; i < reviewRounds.length; i++) {
    const r = reviewRounds[i];
    const open = i === reviewOpen;
    for (const pin of [r.guess, r.answer]) {
      if (pin.state === 'idle') continue;
      pin.update(dt, state.elapsed, scale * REVIEW_PIN_SCALE * (open ? 1 : REVIEW_CONTEXT_SCALE));
      if (pin.state === 'idle') continue;
      if (!open && pin === r.answer) {
        _rv.set(0, 1, 0).applyQuaternion(pin.root.quaternion);
        const limbFade = clamp((reviewFacing(_rv) + 0.02) / 0.12, 0, 1);
        pin.capMat.uniforms.uOpacity.value *= limbFade;
        pin.stemMat.uniforms.uOpacity.value *= limbFade;
        for (const mark of [pin.answerDarkRing, pin.answerPingCasing, pin.answerPing]) mark.material.opacity *= limbFade;
        pin.core.material.opacity *= limbFade;
        continue;
      }
      // badge sprites ignore depth, so fade them out as their pin rounds the limb
      if (pin.badge) {
        _rv.set(0, 1, 0).applyQuaternion(pin.root.quaternion);
        pin.badge.material.opacity *= clamp((reviewFacing(_rv) + 0.02) / 0.12, 0, 1);
      }
    }
    if (r.line.visible) r.line.material.opacity = damp(r.line.material.opacity, 0.75, 10, dt);
  }
  getFriendLayer()?.update(dt, scale); // friends' pins, on the reveal and in a recap
}

export function enterReview(focus = -1) {
  if (state.daily.results.length !== 5) return;
  clearReveal();
  hideScreens();
  state.gameMode = 'review';
  window.__canGuess = false;
  document.body.classList.add('game-review');
  reviewEls.screen.hidden = false;
  reviewEls.eyebrow.textContent = "Today's rounds"; // a prior day's review retitles it
  // This screen is about distance, not points (Sean, 2026-11-09): the
  // header carries the total km off across the five rounds.
  const totalKm = state.daily.results.reduce((sum, result) => sum + result.distance, 0);
  reviewEls.hint.textContent = `${formatKm(totalKm)} off today`;
  tickCountdown();
  loadFriendLayer().then((friends) => {
    if (friends && state.gameMode === 'review') friends.enterFriendReview(reviewDay().date, reviewOpen);
  });
  state.vYaw = state.vPitch = state.autoSpin = 0;
  openRecap(focus >= 0 ? focus : 0);
}

// A prior day's review (only yesterday is offered): the same review screen,
// recap card, pins, routes, outlines and friends layer as today's, driven by
// the day record past-pin-day.js rebuilt instead of the live Daily. `onExit`
// is where Close and Results hand back to (default: today's results).
// clearReveal runs first because it also drops any earlier past-day record;
// the new one is parked after it.
export function enterPastReview(day, onExit = showResults) {
  if (!day || day.results?.length !== 5) return false;
  clearReveal();
  hideScreens();
  setReviewDay(day);
  pastReturn = onExit;
  state.gameMode = 'review';
  window.__canGuess = false;
  document.body.classList.add('game-review');
  reviewEls.screen.hidden = false;
  reviewEls.eyebrow.textContent = datelineHeader('Yesterday', day.date);
  reviewEls.hint.textContent = `${formatKm(day.results.reduce((sum, result) => sum + result.distance, 0))} off`;
  tickCountdown();
  loadFriendLayer().then((friends) => {
    if (friends && state.gameMode === 'review' && reviewDay().date === day.date) friends.enterFriendReview(day.date, reviewOpen);
  });
  state.vYaw = state.vPitch = state.autoSpin = 0;
  openRecap(0);
  return true;
}

// The Yesterday group's tap on the Pin results card: rebuild yesterday's five
// rounds from the server's per-date records and open the recap on them. Closing
// returns to today's results, where the player was. Resolves false (the group
// says so) when yesterday cannot be rebuilt.
async function openYesterdayReview() {
  const [{ loadPastPinDay }, { yesterdayKey }] = await Promise.all([import('../game/past-pin-day.js'), import('../game/dateline-view.js')]);
  const day = await loadPastPinDay(yesterdayKey(state.daily.date));
  return day ? enterPastReview(day, showResults) : false;
}

// Close and Results: a prior day's review returns to where the player came
// from; today's goes to today's results, as it always did.
function leaveReview() {
  const back = isPastReview() ? pastReturn : null;
  (back || showResults)();
}

// The friends-pins toggle for round i: shows or hides the friend layer and
// picks the framing to match - answer centered with every guess (the
// player's plus every friend's) in frame when on, the plain pair framing
// when off - then reframes the camera for whichever is current. Hidden when
// the round has no friend pins to toggle. Split out of openRecap so the
// toggle button can re-run just this part without resetting the rest of the
// card (expanded state, pager, outlines).
function syncRecapFriends(i) {
  const r = reviewRounds[i];
  const day = reviewDay();
  const dayPins = cachedFriendPins(day.date);
  const friendsHere = dayPins?.locations?.[day.ids[i]]?.friends;
  reviewEls.friendsToggle.hidden = !friendsHere?.length;
  reviewEls.friendsToggle.setAttribute('aria-pressed', String(state.recapFriendPins));
  const showFriends = Boolean(friendsHere?.length) && state.recapFriendPins;
  // The day's pins are not in yet (dayPins null): hand the round to the
  // friend layer anyway, so it can reserve the strip's height in the card
  // before the framing below is measured (R1). A fetched day with no
  // friends on this round clears as before.
  if (showFriends || (!dayPins && state.recapFriendPins)) getFriendLayer()?.recap(i);
  else getFriendLayer()?.clear();
  // the card is laid out now, so the strip between bar and card is known
  const strip = safeStrip(reviewEls.bar, reviewEls.card);
  if (showFriends) {
    const guesses = [r.a, ...friendsHere.map((f) => latLngToVec3(f.guess.lat, f.guess.lng))];
    frameAnswerCenteredRevealPoints(r.b, guesses, strip);
  } else {
    frameRevealPoints(r.a, r.b, strip);
  }
}

function toggleRecapFriends() {
  state.recapFriendPins = !state.recapFriendPins;
  safeSetItem(RECAP_FRIEND_PINS_KEY, state.recapFriendPins ? 'on' : 'off');
  syncRecapFriends(reviewOpen);
}

// The recap photo band (R2 in REPORT-POSTGAME-LOADING.md): the band carries
// a tone behind the photo, and the photo fades in over about 150 ms once it
// has decoded, instead of popping into the reserved band. A decode that
// loses a paging race (the thumb has moved on to another round's photo)
// never touches the new photo's fade.
function setRecapThumb(item) {
  const img = reviewEls.thumb;
  setThumb(img, item.image);
  img.classList.remove('is-in');
  if (!item.image) return;
  const src = img.src;
  const show = () => { if (img.src === src) img.classList.add('is-in'); };
  if (typeof img.decode === 'function') img.decode().then(show, show);
  else show();
}

// Opens round i's recap: drops its pins/line (releasing every other round's),
// fills in the card, points the pager at it, and reframes the camera.
export function openRecap(i) {
  if (i < 0 || i >= reviewRounds.length) return;
  const day = reviewDay();
  const result = day.results[i];
  const item = day.selected[i];
  reviewOpen = i;
  showRoundVisuals(i);
  reviewEls.tag.textContent = `Round ${i + 1} of 5`;
  reviewEls.name.textContent = item.clue;
  reviewEls.distance.textContent = formatKm(result.distance);
  reviewEls.fact.textContent = item.fact;
  const bestLine = placeBestLine(cachedFriendPins(day.date)?.bests?.[day.ids[i]]);
  reviewEls.best.hidden = !bestLine;
  reviewEls.best.textContent = bestLine;
  setRecapThumb(item);
  reviewEls.card.classList.remove('expanded');
  reviewEls.card.querySelector('.recap-expand')?.setAttribute('aria-expanded', 'false');
  reviewEls.card.hidden = false;
  // The correct country's outline (plus the state outline for US cities),
  // same treatment as the in-round reveal, so friend pins read as in or
  // out of the country at a glance. Cleared by clearReveal on showResults.
  showAnswerOutlines(item, false);
  reviewEls.pagerPrev.disabled = i <= 0;
  reviewEls.pagerNext.disabled = i >= 4;
  syncRecapFriends(i);
}

export function segmentDist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-6), 0, 1);
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

// Nearest round under a tap: pin heads, badges and bases first, then the
// route. Only the open round's pins and line are ever visible, so a hit
// just reopens the round that's already showing; a miss does nothing.
export function pickReviewRound(x, y) {
  if (getFriendLayer()?.pick(x, y)) return; // a friend's pin in the open recap
  let best = -1;
  let bestD = Infinity;
  const w = new THREE.Vector3();
  reviewRounds.forEach((r, i) => {
    for (const pin of [r.guess, r.answer]) {
      if (!pin.root.visible || reviewFacing(pin === r.guess ? r.a : r.b) <= 0) continue;
      for (const part of [pin.core, pin.badge, pin.root].filter(Boolean)) {
        const [sx, sy] = screenOf(part.getWorldPosition(w));
        const d = Math.hypot(sx - x, sy - y);
        if (d < REVIEW_PIN_HIT && d < bestD) { best = i; bestD = d; }
      }
    }
    if (!r.line.visible) return;
    let prev = null;
    for (const p of r.points) {
      const s = reviewFacing(p) > 0 ? screenOf(w.copy(p).applyQuaternion(globe.quaternion)) : null;
      if (s && prev) {
        const d = segmentDist(x, y, prev, s) + 8; // pins win ties
        if (d < REVIEW_LINE_HIT + 8 && d < bestD) { best = i; bestD = d; }
      }
      prev = s;
    }
  });
  if (best >= 0) {
    if (navigator.vibrate) navigator.vibrate(8);
    openRecap(best);
  }
}

// The play and share buttons. The share button passes the Daily text that
// used to be shareResult's default.
export function initDailyGame(main) {
  ({ applyCardTier, passportEntryFor, bindPostcard, recordHistory, syncPassport, clearReveal, Pin,
    makeOwnBadgeTexture, ownBadgeKind, ANSWER_COLOR, latLngToVec3, routeAxis, routeRadius, globe, camera, frameRevealPoints,
    frameAnswerCenteredRevealPoints, safeStrip } = main);
  gameEls.play.addEventListener('click', startGame);
  gameEls.share.addEventListener('click', () => shareResult(shareText()));
  gameEls.resultsReview.addEventListener('click', () => enterReview());
}

// The next-game line and its one-second tick. It lives in the page flow
// at the foot of the results screen, under the rounds: a countdown is not
// an action, so it does not take space in the sticky action dock.
export function initDailyCountdown() {
  nextGame = document.createElement('p');
  nextGame.className = 'next-game';
  nextGame.innerHTML = '<span class="next-game-label">Next game in</span> <b class="next-game-time" role="timer">--:--:--</b><small class="next-game-sub" hidden></small>';
  const breakdown = gameEls.results.querySelector('.round-breakdown');
  if (breakdown) breakdown.after(nextGame);
  else (gameEls.results.querySelector('.results-dock') || gameEls.status).append(nextGame);
  nextGameLabel = nextGame.querySelector('.next-game-label');
  nextGameTime = nextGame.querySelector('.next-game-time');
  nextGameSub = nextGame.querySelector('.next-game-sub');
  countdownDay = localDateKey();
  setInterval(tickCountdown, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    tickCountdown();
    refreshResultsInPlace();
  });
  nextGame.addEventListener('click', () => { if (nextGame.classList.contains('ready')) openNewDaily(); });
}

// The results header, the review screen, its pins and routes, and listeners.
export function initReview() {

  const reviewScreen = document.createElement('section');
  reviewScreen.className = 'screen review-screen';
  reviewScreen.hidden = true;
  reviewScreen.innerHTML = `
  <header class="review-bar glass">
    <div class="review-title"><p class="eyebrow">Today's rounds</p><p class="review-hint"></p></div>
    <button class="review-pill" data-act="results">Results</button>
    <span class="review-countdown" data-act="next-daily" role="timer"></span>
  </header>
  <article class="reveal-card recap-card glass" hidden>
    <div class="recap-band">
      <img class="recap-thumb" alt="" loading="lazy" hidden onerror="this.hidden=true">
      <div class="recap-band-shade"></div>
      <div class="recap-head"><div><p class="recap-tag"></p><h3></h3></div>
      <div class="recap-nav">
        <button type="button" class="pager-arrow" data-act="prev" aria-label="Previous round">‹</button>
        <button type="button" class="pager-arrow" data-act="next" aria-label="Next round">›</button>
        <button class="icon-close" aria-label="Close review">×</button>
      </div></div>
      <div class="score-line"><div><span class="recap-distance"></span><small>away</small></div><button type="button" class="recap-friends-toggle" data-act="friends-toggle" aria-pressed="true" hidden>Friends' pins</button></div>
      <button type="button" class="recap-expand" data-act="expand" aria-expanded="false" aria-label="Expand photo and description"><span class="recap-grip-bar"></span></button>
    </div>
    <p class="recap-fact"></p>
    <p class="recap-best" hidden></p>
  </article>`;
  document.getElementById('game').append(reviewScreen);
  setReviewEls({
    screen: reviewScreen,
    bar: reviewScreen.querySelector('.review-bar'),
    hint: reviewScreen.querySelector('.review-hint'),
    countdown: reviewScreen.querySelector('.review-countdown'),
    card: reviewScreen.querySelector('.recap-card'),
    tag: reviewScreen.querySelector('.recap-tag'),
    name: reviewScreen.querySelector('.recap-head h3'),
    distance: reviewScreen.querySelector('.recap-distance'),
    thumb: reviewScreen.querySelector('.recap-thumb'),
    fact: reviewScreen.querySelector('.recap-fact'),
    best: reviewScreen.querySelector('.recap-best'),
    pagerPrev: reviewScreen.querySelector('[data-act="prev"]'),
    pagerNext: reviewScreen.querySelector('[data-act="next"]'),
    friendsToggle: reviewScreen.querySelector('.recap-friends-toggle'),
    eyebrow: reviewScreen.querySelector('.review-title .eyebrow'),
  });
  reviewCountdown = reviewEls.countdown;

  // One guess pin, answer pin and route per round, built once and re-dropped
  // each time the review opens.
  reviewRounds = Array.from({ length: 5 }, (_, i) => {
    const guess = new Pin({ color: drawInkColor(), badge: makeOwnBadgeTexture(), own: true, badgeKind: ownBadgeKind() });
    const answer = new Pin({ color: ANSWER_COLOR, badge: null, answer: true, round: i + 1 });
    guess.capMat.uniforms.uPulse.value = answer.capMat.uniforms.uPulse.value = 0; // ten pulsing pins is noise
    const material = new LineMaterial({
      color: TRUTH_COLOR,
      linewidth: 2,
      transparent: true,
      opacity: 0.75,
      depthWrite: false, // depth-tested (unlike the reveal line) so far-side routes hide behind the globe
    });
    material.resolution.set(state.viewW, state.viewH);
    const line = new LineSegments2(new LineGeometry(), material);
    line.visible = false;
    line.renderOrder = 6;
    globe.add(guess.root, answer.root, line);
    return { guess, answer, line, points: [] };
  });
  window.addEventListener('resize', () => reviewRounds.forEach((r) => r.line.material.resolution.set(state.viewW, state.viewH)));
  if (gameEls.postcardSummaryContinue) {
    gameEls.postcardSummaryContinue.addEventListener('click', () => postcardSummaryNext());
  }
  gameEls.results.addEventListener('click', (e) => {
    if (e.target === gameEls.results) enterReview(); // tap outside the card
  });
  const setRecapExpanded = (expanded) => {
    reviewEls.card.classList.toggle('expanded', expanded);
    reviewEls.card.querySelector('.recap-expand')?.setAttribute('aria-expanded', String(expanded));
  };
  // A vertical flick on the card opens or closes it, same as the reveal
  // sheet; the click that follows the pointerup is swallowed so it does
  // not toggle straight back (Sean, 2026-11-09: tap or swipe expands).
  let recapSwipeY = null;
  let recapSwiped = false;
  reviewEls.card.addEventListener('pointerdown', (e) => {
    recapSwipeY = e.target.closest('button') ? null : e.clientY;
    recapSwiped = false;
  });
  reviewEls.card.addEventListener('pointerup', (e) => {
    if (recapSwipeY == null) return;
    const dy = e.clientY - recapSwipeY;
    recapSwipeY = null;
    if (Math.abs(dy) < 24) return;
    recapSwiped = true;
    setRecapExpanded(dy < 0);
  });
  reviewEls.card.addEventListener('pointercancel', () => { recapSwipeY = null; });
  reviewEls.screen.addEventListener('click', (e) => {
    if (recapSwiped) { recapSwiped = false; return; }
    const act = e.target.closest('[data-act]');
    if (e.target.closest('.icon-close')) leaveReview();
    else if (act && act.dataset.act === 'results') leaveReview();
    else if (act && act.dataset.act === 'next-daily' && act.classList.contains('ready')) openNewDaily();
    else if (act && act.dataset.act === 'prev') openRecap(reviewOpen - 1);
    else if (act && act.dataset.act === 'next') openRecap(reviewOpen + 1);
    else if (act && act.dataset.act === 'expand') {
      setRecapExpanded(!reviewEls.card.classList.contains('expanded'));
    }
    else if (act && act.dataset.act === 'friends-toggle') toggleRecapFriends();
    else if (e.target.closest('.recap-card') && !e.target.closest('button')) {
      setRecapExpanded(!reviewEls.card.classList.contains('expanded'));
    }
    else if (act && act.dataset.act === 'goto') openRecap(Number(act.dataset.round));
  });

}
