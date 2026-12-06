import * as THREE from 'three';
import { initPvpApi } from './pvp/api.js';
import { initPvpHome, pvpLinkInvite, pvpLinkIsGroup, showPvpHome } from './pvp/home.js';
import { initPvpH2h, openPvpJoin } from './pvp/h2h.js';
import { initPvpGroup, openPvpGroupJoin } from './pvp/group.js';
import { initPvpPlay, pvpLeave, pvpSubmit, pvpNext, pvpRenderVs } from './pvp/play.js';
import {
  SCENE_MIN_DIST, PITCH_LIMIT, FRICTION, AUTO_SPIN, RESET_DAILY, STREAK_KEY, HISTORY_KEY, EXPEDITION_KEY,
  REVEAL_VIEW_KEY, RECAP_FRIEND_PINS_KEY, POSTCARD_ANIM_KEY, PACK_PLACEMENT_KEY, FILING_ANIM_KEY, EARN_NEAR, EARN_BULLSEYE, EARN_PINPOINT, EARN_NAMES, ACCOUNTS_ENABLED,
  EXPEDITIONS_HIDDEN, PWA_SIGNIN_PROMPT_SEEN_KEY,
} from './core/config.js';
import { clamp, damp, smoothstep, distanceKm } from './core/math.js';
import { storageError, safeSetItem, migrateStorage, readJSON, writeJSON } from './core/storage.js';
import { audio, initAudio } from './core/audio.js';
import { setThumb, createHomeButton, showConfirmModal, initConfirmModal } from './core/dom.js';
import { localDateKey, COUNTRY_FLAGS, flagForLocation, closestGuessLines, formatGameShare, countryKey } from './core/format.js';
import { state, postcardAnimValue } from './core/state.js';
import {
  ANSWER_COLOR, latLngToVec3, setGlobeQuaternion, canvas, hud, renderer, scene, camera, globe, stars, initScene, initAtmosphere,
  pointers, radPerPx,
} from './globe/scene.js';
import {
  globeMat, initGlobeSurface, initImagery, initAssets, updateSatellite, updateLandReveal, outlineMaterials, outlineMeshes,
  locationsP, pinsP, loadJobDone, renderLoad, getJSON, unwrap, addToPath, ISLAND_BLOB_TEXELS, inset,
} from './globe/surface.js';
import { traceMark } from './globe/zoom-trace.js';
import {
  initOutlines, countryData, countryBands, countriesP, countryBandsP, countryGeom, bordersHit, showCountryOutline, showRegionOutline, showExtentOutline,
  updateCountryOutline, countryOutline, regionOutline, extentOutline, stateData, statesP, hasKey, keyName, landAreas, landAreasP,
} from './globe/outlines.js';
import {
  initPin, Pin, makeBadgeTexture, pins, correctPin, pinch, applyDrag, sphereHit, nearAngle,
} from './globe/pin.js';
import {
  initReveal, answerLine, answerLineMaterial, peekSlot, timeScale, clearReveal, buildAnswerPath, placeRevealVisual, frameRevealPoints, frameRevealCap,
  frameNorthUpRevealPoints, frameAnswerCenteredRevealPoints, showRevealSheet, showLineLabel, startRevealBeat,
  beginBullseyeReveal, beginTravelReveal, whenPostcardDone, travelView, routeAxis, routeRadius, safeStrip, applyCameraNear,
  updateTravelAnimation, travelPinScale, updateLineLabel,
} from './globe/reveal.js';
import {
  gameEls, pvp, pvpScreenEls, initRound, setGuessHint, showLockButton, clearPendingGuess, nearLockButton, nearTopUI,
  hideScreens, showRound, revealGuess, nextRound, currentItem, revealThumbCurrent, pvpRevealTimeout,
} from './game/round.js';
import { scoreGuess } from './game/scoring.js';
import { setExtentData } from './game/extents.js';
import { initDrawInteraction, refreshDrawPreview } from './game/draw-interaction.js';
import { initDrawMode } from './modes/draw-mode.js';
import { extentTest, initExtentTest, extentTestRoundHeader, extentTestRecordGuess, extentTestRevealCard, extentTestNext } from './modes/extent-test.js';
import { shareResult } from './game/share.js';
import {
  survival, initSurvival, startSurvival, enterSurvival, survivalRoundHeader, survivalRecordGuess, survivalRevealCard, survivalNext,
} from './modes/survival.js';
import {
  borders, bordersEntry, initTapCountry, startBorders, revealBorders, bordersBest, bordersShareText, syncBordersEntry,
  bordersRoundHeader, bordersClue, bordersNext,
} from './modes/tap-country.js';
import {
  blackoutEntry, blackoutPicker, initBlackout, syncBlackoutMask, resetBlackout, saveBlackoutBest, blackoutFill, blackoutComplete,
  saveBlackoutRun, clearBlackoutRun,
  blackoutProgressText, blackoutBestSummary, showBlackoutGameOver, blackoutShareText, showBlackoutPicker,
  startBlackoutTimer, completeBlackoutTimer,
} from './modes/blackout.js';
import {
  expeditionRun, expeditionPicker, initExpeditions, expeditionsLoaded, updateExpeditionEntry, completeExpeditionRound,
  expeditionRoundHeader, expeditionRevealCard, expeditionNext, weeklyRoutesLoaded,
} from './modes/expeditions.js';
import { endless, initEndless, endlessNext, endlessRoundHeader } from './modes/endless.js';
import { initLandmarks, landmarkPool } from './modes/landmarks.js';
import {
  trivia, initTrivia, startTrivia, triviaBankLoaded, triviaRoundHeader, triviaRecordGuess, triviaNext, triviaShareText, triviaHubLine,
} from './modes/trivia.js';
import { pack, initPack, syncPackButton, packRoundHeader, packRecordGuess, packIsLastCard, packNext } from './modes/pack.js';
import { AUDIT_MODE, initAudit, auditFlagsLocationsLoaded, addAuditFlagButton, mountAuditBanner } from './modes/audit.js';
import {
  initDailyGame, initDailyCountdown, initReview, loadDaily, saveDaily, streakText, syncDailyButton, startGame, runHaul, openDailyIntent,
  showRunHaul, showPostcardSummary, hideReviewVisuals, pickReviewRound, updateReview, reviewEls,
} from './modes/daily-game.js';
import { initStats, recordHistory, statsEntry } from './meta/stats.js';
import {
  initPassportStore, readPassport, recordVisit, applyCardTier, isVisited, tierOf, continentOf, passportLocation,
  findLocation, buildPassportDots, resetLocationIndex, passportDots, passportDirty, CONTINENT_ORDER,
} from './meta/passport-store.js';
import {
  initPassportHome, initPassport, syncPassport, passportEntryFor, countryIndex, buildCountryIndex,
  passportEntry, collectionsEntry, bindPostcard, postcardShareText, passportMysterySlot, openPassport, openPackPlacement,
} from './meta/passport.js';
import { setExtentPostcards } from './meta/extent-postcards.js';

if (window.__boot) window.__boot('3D engine loaded');

// URL shortcut: ?reset=daily drops today's saved game (keeps passport, streak
// and history) so the daily is rebuilt from the current locations.json. Runs
// before anything reads storage; the fetch below skips the HTTP cache so a
// stale locations.json can't rebuild the old set.
// Audit mode (retired 2026-10-12, QUARANTINED) and its flag: src/modes/audit.js.
export let pendingFriendInviteToken = null;
if (ACCOUNTS_ENABLED) {
  const url = new URL(location.href);
  pendingFriendInviteToken = url.searchParams.get('friend');
  if (pendingFriendInviteToken !== null) {
    url.searchParams.delete('friend');
    history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }
  // Banking integration (lanes 2 and 3): the account sheet reads the pending
  // token through these window hooks, which close over the live module
  // binding above, so clearing here clears it for every consumer.
  window.getPendingFriendToken = () => pendingFriendInviteToken;
  window.clearPendingFriendToken = () => { pendingFriendInviteToken = null; };
}

if (RESET_DAILY) {
  try { localStorage.removeItem('where-on-earth-v1'); } catch (error) { console.error('[reset] daily', error); }
  history.replaceState(null, '', location.pathname + location.hash);
}

// Recommended home variant: ?home=recs gates the simplified layout.
const isRecsHome = new URLSearchParams(location.search).get('home') === 'recs';
if (isRecsHome) document.body.classList.add('home-recs');

// ---------------------------------------------------------------------------
// Version check: if the server has a newer version, show a reload banner.
// This handles iOS Safari caching the HTML despite no-cache headers.
// ---------------------------------------------------------------------------
(function checkVersion() {
  const meta = document.querySelector('meta[name="app-version"]');
  const current = meta ? meta.content : 'DEV';
  if (current === 'DEV') return;
  async function check() {
    try {
      const res = await fetch(location.pathname, { cache: 'no-store' });
      const html = await res.text();
      const m = html.match(/<meta name="app-version" content="([^"]+)"/);
      if (m && m[1] !== current) {
        let banner = document.getElementById('update-banner');
        if (!banner) {
          banner = document.createElement('button');
          banner.id = 'update-banner';
          banner.textContent = 'New version available. Tap to reload';
          banner.style.cssText = 'position:fixed;z-index:9999;top:0;left:0;right:0;padding:12px;background:#f5c451;color:#000;font-weight:700;border:0;cursor:pointer;';
          banner.onclick = () => location.reload();
          document.body.appendChild(banner);
        }
      }
    } catch (e) {}
  }
  // Check on visibility change (covers back-nav) and every 5 minutes
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 5 * 60 * 1000);
})();

// The globe (src/globe/), built in the order its sections always ran.
initScene();
initGlobeSurface();
initAtmosphere();
initImagery();
initAssets();

initOutlines();

// Pins and the view's input. The Lock in button and the review's tap target
// live above the globe, so pin.js reaches them through this host, along with
// the reveal and outline line materials its resize() keeps sharp.
const pinHost = {
  showLockButton, setGuessHint, nearLockButton, nearTopUI, pickReviewRound,
  get answerLineMaterial() { return answerLineMaterial; },
  get countryOutline() { return countryOutline; },
  get regionOutline() { return regionOutline; },
  get extentOutline() { return extentOutline; },
};
initPin(pinHost);
initDrawInteraction();

// The reveal reaches the round screen only through this host.
const revealHost = { gameEls, currentItem, revealThumbCurrent, clearPendingGuess, hideReviewVisuals, applyCardTier };
initReveal(revealHost);

migrateStorage();

try {
  const savedRevealView = localStorage.getItem(REVEAL_VIEW_KEY);
  if (savedRevealView === 'flyover' || savedRevealView === 'north-up') state.revealViewPreference = savedRevealView;
} catch (error) {
  storageError('Read failed', REVEAL_VIEW_KEY, error);
}
try {
  const savedRecapFriendPins = localStorage.getItem(RECAP_FRIEND_PINS_KEY);
  if (savedRecapFriendPins === 'on' || savedRecapFriendPins === 'off') state.recapFriendPins = savedRecapFriendPins === 'on';
} catch (error) {
  storageError('Read failed', RECAP_FRIEND_PINS_KEY, error);
}
try {
  const savedPostcardAnim = localStorage.getItem(POSTCARD_ANIM_KEY);
  if (savedPostcardAnim === 'on' || savedPostcardAnim === 'off') {
    state.postcardAnim = postcardAnimValue(savedPostcardAnim);
  } else {
    const savedPackPlacement = localStorage.getItem(PACK_PLACEMENT_KEY);
    const savedFilingAnim = localStorage.getItem(FILING_ANIM_KEY);
    state.postcardAnim = postcardAnimValue(savedPostcardAnim, savedPackPlacement, savedFilingAnim);
    if (savedPackPlacement !== null || savedFilingAnim !== null) safeSetItem(POSTCARD_ANIM_KEY, state.postcardAnim ? 'on' : 'off');
  }
} catch (error) {
  storageError('Read failed', POSTCARD_ANIM_KEY, error);
}

initAudio();

const MUTE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none"/><path class="waves" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/><path class="slash" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
const muteButtons = [gameEls.round.querySelector('.round-meta')].map((parent) => {
  const button = document.createElement('button');
  button.className = 'mute-toggle';
  button.innerHTML = MUTE_ICON;
  parent.firstElementChild.after(button); // centred between round and weight
  return button;
});
function syncMuteButtons() {
  for (const button of muteButtons) {
    button.classList.toggle('muted', audio.muted);
    button.setAttribute('aria-label', audio.muted ? 'Unmute sound' : 'Mute sound');
    button.setAttribute('aria-pressed', String(audio.muted));
  }
}
muteButtons.forEach((button) => button.addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
  syncMuteButtons();
}));
syncMuteButtons();

// The shared round screen. The globe, the modes, the Daily's screens and the
// passport store sit outside the game layer, so they reach it through this host.
const roundHost = {
  pins, correctPin, answerLine, peekSlot, latLngToVec3, buildAnswerPath, placeRevealVisual,
  frameRevealPoints, frameNorthUpRevealPoints, showCountryOutline, showExtentOutline, showLineLabel, showRevealSheet,
  startRevealBeat, beginBullseyeReveal, beginTravelReveal,
  whenPostcardDone, clearReveal,
  survival, borders, expeditionRun, endless, expeditionRoundHeader, bordersRoundHeader,
  survivalRoundHeader, endlessRoundHeader, bordersClue, survivalRecordGuess, completeExpeditionRound,
  expeditionRevealCard, survivalRevealCard, bordersNext, survivalNext, expeditionNext, endlessNext,
  revealBorders, pvpRenderVs, pvpNext, pvpSubmit,
  saveDaily, runHaul, showPostcardSummary, recordVisit, applyCardTier, isVisited,
  trivia, triviaRoundHeader, triviaRecordGuess, triviaNext,
  pack, packRoundHeader, packRecordGuess, packIsLastCard, packNext,
  extentTest, extentTestRoundHeader, extentTestRecordGuess, extentTestRevealCard, extentTestNext,
  get reviewEls() { return reviewEls; },
};
initRound(roundHost);

// The Daily's screens (src/modes/daily-game.js) reach the globe and the
// passport pages through this host.
const dailyGameHost = {
  applyCardTier, passportEntryFor, bindPostcard, recordHistory, syncPassport, clearReveal, Pin,
  makeBadgeTexture, ANSWER_COLOR, latLngToVec3, routeAxis, routeRadius, globe, camera,
  frameRevealPoints, frameAnswerCenteredRevealPoints, safeStrip, travelView, nearAngle,
};
initDailyGame(dailyGameHost);

// Next-daily countdown (src/modes/daily-game.js), shown on the results and
// review screens in place of a replay.
initDailyCountdown();

// ---------------------------------------------------------------------------
// Game modes live in src/modes/. They reach main.js only through modeHost:
// the round screen and reveal seams, shared game state, and each other's
// entry points, so no mode module imports main.js. Getters cover state that
// is reassigned, or declared further down this file.
// ---------------------------------------------------------------------------
const modeHost = {
  get gameMode() { return state.gameMode; },
  set gameMode(value) { state.gameMode = value; },
  get locations() { return state.locations; },
  get landmarks() { return state.landmarks; },
  findLocation,
  get countryData() { return countryData; },
  get countryBands() { return countryBands; },
  get countryIndex() { return countryIndex; },
  get stateData() { return stateData; },
  get landAreas() { return landAreas; },
  hasKey,
  keyName,
  get CONTINENT_ORDER() { return CONTINENT_ORDER; },
  get activePin() { return state.activePin; },
  get blackoutEntry() { return blackoutEntry; },
  COUNTRY_FLAGS,
  ISLAND_BLOB_TEXELS,
  gameEls,
  peekSlot,
  pins,
  correctPin,
  answerLine,
  renderer,
  globeMat,
  runHaul,
  countriesP,
  countryBandsP,
  statesP,
  landAreasP,
  survival,
  borders,
  trivia,
  pack,
  expeditionRun,
  endless,
  EXPEDITION_KEY,
  clamp,
  readJSON,
  writeJSON,
  safeSetItem,
  showRound,
  showRunHaul,
  clearReveal,
  hideScreens,
  goHome,
  createHomeButton,
  formatGameShare,
  closestGuessLines,
  shareResult,
  flagForLocation,
  radPerPx,
  bordersHit,
  setThumb,
  latLngToVec3,
  buildAnswerPath,
  frameRevealPoints,
  frameRevealCap,
  showCountryOutline,
  showRegionOutline,
  showExtentOutline,
  startRevealBeat,
  countryGeom,
  addToPath,
  unwrap,
  startBorders,
  bordersBest,
  bordersShareText,
  resetBlackout,
  startBlackoutTimer,
  completeBlackoutTimer,
  saveBlackoutBest,
  blackoutFill,
  saveBlackoutRun,
  clearBlackoutRun,
  blackoutComplete,
  blackoutProgressText,
  blackoutBestSummary,
  showBlackoutGameOver,
  blackoutShareText,
  startTrivia,
  triviaShareText,
  triviaHubLine,
  passportEntryFor,
  openPassport,
  openPackPlacement,
  bindPostcard,
  applyCardTier,
  passportMysterySlot,
};

// ---------------------------------------------------------------------------
// Endless mode (QUARANTINED: disabled, kept intact) lives in
// src/modes/endless.js.
// ---------------------------------------------------------------------------
initEndless(modeHost);

function setupRecsHome() {
  const modeButtons = document.querySelector('.mode-buttons');
  if (!modeButtons) return;

  // Daily button: update sub-line and add pack marker
  const playButton = document.getElementById('play-button');
  if (playButton) {
    const desc = playButton.querySelector('.mode-desc');
    if (desc) desc.textContent = '5 places · about 2 minutes';
    // Pack marker as separate tap target
    if (!playButton.querySelector('.pack-marker')) {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'pack-marker';
      marker.setAttribute('aria-label', 'Open the postcard packs');
      marker.innerHTML = '<span class="mode-name" aria-hidden="true">✦</span><small class="mode-desc">Pack ready</small>';
      marker.addEventListener('click', (e) => {
        e.stopPropagation();
        const packBtn = document.getElementById('pack-button');
        if (packBtn && !packBtn.disabled) packBtn.click();
      });
      playButton.appendChild(marker);
    }
  }

  // Expeditions button: make visible in variant (unless the mode is hidden)
  const expeditionsButton = document.getElementById('expeditions-button');
  if (expeditionsButton && !EXPEDITIONS_HIDDEN) {
    expeditionsButton.classList.add('recs-visible');
    expeditionsButton.classList.remove('entry-pending');
    expeditionsButton.hidden = false;
  }

  // Hide original Practice and Challenge buttons
  const survivalHubButton = document.getElementById('survival-hub-button');
  if (survivalHubButton) survivalHubButton.style.display = 'none';
  const pvpButton = document.getElementById('pvp-button');
  if (pvpButton) pvpButton.style.display = 'none';

  // "More ways to play": a direct grid child so it takes the shared mode-button
  // styles and grid gap; a single button opening the Practice hub
  if (!document.getElementById('recs-more-ways-button')) {
    const moreWaysBtn = document.createElement('button');
    moreWaysBtn.type = 'button';
    moreWaysBtn.id = 'recs-more-ways-button';
    moreWaysBtn.innerHTML = '<span class="mode-name">More ways to play</span><small class="mode-desc">Practice, Tap the Country, and more</small>';
    moreWaysBtn.addEventListener('click', () => {
      const hubBtn = document.getElementById('survival-hub-button');
      if (hubBtn && !hubBtn.disabled) hubBtn.click();
    });
    modeButtons.appendChild(moreWaysBtn);
  }
}

function goHome() {
  borders.active = false;
  survival.active = false;
  endless.active = false;
  expeditionRun.active = false;
  trivia.active = false;
  pack.active = false;
  extentTest.active = false;
  expeditionPicker.hidden = true;
  blackoutPicker.hidden = true;
  pvpLeave();
  window.__pendingEarn = null;
  document.querySelector('.earn-toast')?.remove();
  clearReveal();
  hideScreens();
  state.gameMode = 'start';
  gameEls.start.hidden = false;
  document.body.className = isRecsHome ? 'game-start home-recs' : 'game-start';
  window.__canGuess = false;
  state.targetDist = 3;
  syncPassport();
  syncDailyButton();
  if (isRecsHome) setupRecsHome();
  syncPackButton();
}

initConfirmModal();

async function confirmGoHome() {
  // Don't confirm if no game is in progress
  if (state.gameMode === 'start') {
    goHome();
    return;
  }
  // PvP: the server clock keeps running in a live round; a reveal is saved.
  if (pvp.active) {
    if (state.gameMode !== 'guess' || await showConfirmModal({
      title: 'Leave this round?',
      message: 'The 20 second timer keeps running. A round you do not lock in scores 0.',
      confirmLabel: 'Leave round',
      cancelLabel: 'Keep playing',
    })) goHome();
    return;
  }
  // Don't confirm if game is complete (on results page); nothing to lose
  if (state.daily.complete || (typeof endless !== 'undefined' && endless.complete)) {
    goHome();
    return;
  }
  // Daily is the default game while no alternate mode is active. Its state is
  // persisted after each round, so returning home does not discard progress.
  // The Daily postcard pack saves each card on reveal, the same way.
  const isDailyGame = pack.active || (!endless.active && !survival.active && !expeditionRun.active && !borders.active && !trivia.active);
  const message = isDailyGame
    ? 'Your progress is saved. You can continue later.'
    : 'Your current game progress will be lost.';
  if (await showConfirmModal({
    title: 'Return to home?',
    message,
    confirmLabel: 'Return home',
    cancelLabel: 'Keep playing',
  })) {
    goHome();
  }
}

// Event delegation: catches all .home-nav clicks, even dynamically added ones.
// Also normalizes the button appearance.
document.addEventListener('click', (e) => {
  const target = e.target instanceof Element ? e.target : e.target?.parentElement;
  const btn = target?.closest?.('.home-nav');
  if (!btn) return;
  e.preventDefault();
  // Results are terminal states: the player has no in-progress run to lose.
  if (btn.classList.contains('finished-home-nav')) {
    goHome();
    return;
  }
  confirmGoHome();
});
document.querySelectorAll('.home-nav').forEach((button) => {
  button.setAttribute('aria-label', 'Go home');
  button.textContent = '×';
});

// Lives inside the clue card, so it never costs the globe a row.
gameEls.header.prepend(createHomeButton());

// ---------------------------------------------------------------------------
// Survival (classic), the shared run-over screen and the Survival hub live in
// src/modes/survival.js.
// ---------------------------------------------------------------------------
initSurvival(modeHost);
initDrawMode(modeHost);

// ---------------------------------------------------------------------------
// Survival: Tap the Country (the run, its tap reveal and share text) lives in
// src/modes/tap-country.js.
// ---------------------------------------------------------------------------
initTapCountry(modeHost);

// ---------------------------------------------------------------------------
// Country Blackout (mask canvas, scope picker, results and share text) lives
// in src/modes/blackout.js; the Survival hub's listeners are in survival.js.
// ---------------------------------------------------------------------------
initBlackout(modeHost);

// ---------------------------------------------------------------------------
// The Landmark pool lives in src/modes/landmarks.js; Survival draws from it
// directly since the 2026-10-18 merge.
// ---------------------------------------------------------------------------
initLandmarks(modeHost);

// Trivia clues (the hub's second mode, score-only) lives in src/modes/trivia.js.
initTrivia(modeHost);

// The Daily postcard pack (home row, pack screen, round variant) lives in
// src/modes/pack.js; its saved record in src/meta/pack-store.js.
initPack(modeHost);

// Post-game review (src/modes/daily-game.js): all five rounds on the globe.
initReview();

// ---------------------------------------------------------------------------
// Stats (streaks, averages, the score histogram) lives in src/meta/stats.js.
// It reaches main.js only through statsHost.
// ---------------------------------------------------------------------------
const statsHost = {
  STREAK_KEY,
  HISTORY_KEY,
  gameEls,
  get daily() { return state.daily; },
  set statsScreenEl(value) { state.statsScreenEl = value; },
  readJSON,
  writeJSON,
  syncPassport,
};
initStats(statsHost);

const settingsEntry = document.createElement('button');
settingsEntry.className = 'settings-entry';
settingsEntry.innerHTML = '<svg viewBox="0 0 24 24" width="23" height="23" fill="#DCE9F5" aria-hidden="true"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>';
settingsEntry.setAttribute('aria-label', 'Settings');
settingsEntry.setAttribute('aria-haspopup', 'dialog');
gameEls.startStreak.after(settingsEntry);

const settingsScreen = document.createElement('section');
settingsScreen.className = 'screen settings-screen';
settingsScreen.hidden = true;
settingsScreen.innerHTML = `
  <div class="settings-card glass" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <button class="icon-close" aria-label="Close settings">×</button>
    <h2 id="settings-title">Settings</h2>
    <div class="settings-main">
      <fieldset class="settings-group">
        <legend>Reveal view</legend>
        <div class="settings-segmented">
          <button type="button" data-reveal-view="flyover" aria-pressed="true">Flyover</button>
          <button type="button" data-reveal-view="north-up" aria-pressed="false">North-up</button>
        </div>
      </fieldset>
      <fieldset class="settings-group">
        <legend>Postcard animations</legend>
        <div class="settings-segmented">
          <button type="button" data-postcard-anim="on" aria-pressed="true">On</button>
          <button type="button" data-postcard-anim="off" aria-pressed="false">Off</button>
        </div>
      </fieldset>
      ${ACCOUNTS_ENABLED ? `<div class="settings-account">
        <div><strong>Account</strong><small class="settings-account-detail">Save your progress</small></div>
        <button class="settings-account-action" type="button">Sign in</button>
      </div>
      <div class="settings-account settings-friends">
        <div><strong>Friends</strong><small>Invite friends and compare Daily pins</small></div>
        <button class="settings-account-action settings-friends-action" type="button">Open</button>
      </div>` : ''}
      <a class="settings-credits" href="./credits.html">Imagery credits</a>
      <button class="settings-danger" type="button">Reset all data</button>
    </div>
    <div class="settings-confirm" hidden>
      <p>Are you sure? This will erase all progress, postcards, collections, and stats.</p>
      <div class="settings-actions">
        <button class="settings-danger" type="button">Erase everything</button>
        <button class="settings-cancel" type="button">Cancel</button>
      </div>
    </div>
  </div>`;
document.getElementById('game').appendChild(settingsScreen);
state.settingsScreenEl = settingsScreen;

const settingsEls = {
  screen: settingsScreen,
  card: settingsScreen.querySelector('.settings-card'),
  close: settingsScreen.querySelector('.icon-close'),
  main: settingsScreen.querySelector('.settings-main'),
  confirm: settingsScreen.querySelector('.settings-confirm'),
  reset: settingsScreen.querySelector('.settings-main .settings-danger'),
  danger: settingsScreen.querySelector('.settings-confirm .settings-danger'),
  cancel: settingsScreen.querySelector('.settings-cancel'),
  revealViews: [...settingsScreen.querySelectorAll('[data-reveal-view]')],
  postcardAnim: [...settingsScreen.querySelectorAll('[data-postcard-anim]')],
  account: settingsScreen.querySelector('.settings-account'),
  accountDetail: settingsScreen.querySelector('.settings-account-detail'),
  accountAction: settingsScreen.querySelector('.settings-account-action'),
  friendsAction: settingsScreen.querySelector('.settings-friends-action'),
};

// Stats used to live as a pill in the Passport header; it moved into Settings
// (Sean, 2026-10-22, minimal-passport brief) alongside Imagery credits and
// Reset all data. statsEntry already carries its own click->openStats wiring
// (src/meta/stats.js), relocating the same button keeps that wiring, styled
// here as a settings row instead of a pill (see .settings-main .stats-entry
// in game.css).
settingsScreen.querySelector('.settings-credits').after(statsEntry);

async function syncAccountSetting() {
  if (!ACCOUNTS_ENABLED) return;
  const { readAccountSession } = await import('./account/session.js');
  const session = readAccountSession();
  settingsEls.accountDetail.textContent = session?.sessionToken ? session.emailHint : 'Save your progress';
  settingsEls.accountAction.textContent = session?.sessionToken ? 'Manage' : 'Sign in';
}

// The account sheet is the way in for both states: signed out it runs the
// sign-in flow, signed in it shows friends, invites and its own Sign out
// button. The Settings row must never sign the player out directly, or the
// friends UI has no path from the home screen (Sean, 2026-11-08).
settingsEls.accountAction?.addEventListener('click', async () => {
  const { openAccountSheet } = await import('./account/sheet.js');
  openAccountSheet(settingsEls.accountAction);
});

// A named Friends row, because an account sheet nobody can find might as
// well not exist (Sean, 2026-11-08). Opens the same sheet, scrolled to the
// friends section; signed out, the sheet runs sign-in first.
settingsEls.friendsAction?.addEventListener('click', async () => {
  const { openAccountSheet } = await import('./account/sheet.js');
  await openAccountSheet(settingsEls.friendsAction);
  document.querySelector('.account-friends')?.scrollIntoView({ block: 'nearest' });
});
window.addEventListener('account-session-change', syncAccountSetting);

function syncRevealViewSetting() {
  settingsEls.revealViews.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.revealView === state.revealViewPreference));
  });
}

settingsEls.revealViews.forEach((button) => button.addEventListener('click', () => {
  state.revealViewPreference = button.dataset.revealView;
  safeSetItem(REVEAL_VIEW_KEY, state.revealViewPreference);
  syncRevealViewSetting();
}));
syncRevealViewSetting();

function syncPostcardAnimSetting() {
  settingsEls.postcardAnim.forEach((button) => {
    button.setAttribute('aria-pressed', String((button.dataset.postcardAnim === 'on') === state.postcardAnim));
  });
}

settingsEls.postcardAnim.forEach((button) => button.addEventListener('click', () => {
  state.postcardAnim = button.dataset.postcardAnim === 'on';
  safeSetItem(POSTCARD_ANIM_KEY, state.postcardAnim ? 'on' : 'off');
  syncPostcardAnimSetting();
}));
syncPostcardAnimSetting();

function openSettings() {
  settingsEls.main.hidden = false;
  settingsEls.confirm.hidden = true;
  gameEls.start.hidden = true;
  settingsScreen.hidden = false;
  document.body.className = 'game-settings';
  window.__canGuess = false;
  settingsScreen.scrollTop = 0;
  settingsEls.close.focus();
  syncAccountSetting();
}

function closeSettings() {
  settingsEls.main.hidden = false;
  settingsEls.confirm.hidden = true;
  settingsScreen.hidden = true;
  gameEls.start.hidden = false;
  document.body.className = 'game-start';
  settingsEntry.focus();
}

settingsEntry.addEventListener('click', openSettings);
settingsEls.close.addEventListener('click', closeSettings);
settingsScreen.addEventListener('click', (e) => {
  if (e.target === settingsScreen) closeSettings();
});
// Capture phase on the ancestor runs before statsEntry's own bubble-phase
// click->openStats listener (stats.js), so Settings is hidden first and
// openStats()'s own screen-swap (which runs second) is the one that sticks.
settingsScreen.addEventListener('click', (e) => {
  if (e.target.closest('.stats-entry')) closeSettings();
}, true);
settingsEls.reset.addEventListener('click', () => {
  if (ACCOUNTS_ENABLED) {
    import('./account/session.js').then(({ isSignedIn }) => {
      const copy = settingsEls.confirm.querySelector('p');
      copy.textContent = `Are you sure? This will erase all progress, postcards, collections, and stats.${isSignedIn() ? ' Your account copy is kept. Sign in again to restore it.' : ''}`;
    });
  }
  settingsEls.main.hidden = true;
  settingsEls.confirm.hidden = false;
});
settingsEls.cancel.addEventListener('click', () => {
  settingsEls.confirm.hidden = true;
  settingsEls.main.hidden = false;
});
settingsEls.danger.addEventListener('click', () => {
  Object.keys(localStorage).forEach((key) => {
    if (key.startsWith('where-on-earth-')) localStorage.removeItem(key);
  });
  location.reload();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || settingsScreen.hidden) return;
  if (!settingsEls.confirm.hidden) {
    settingsEls.confirm.hidden = true;
    settingsEls.main.hidden = false;
    return;
  }
  closeSettings();
});

initPassportStore({ globe, latLngToVec3 });

// The start-screen passport summary, the Passport page, Collections and the
// postcard detail live in src/meta/passport.js. They reach main.js only
// through passportHost; the store they read is src/meta/passport-store.js.
const passportHost = {
  AUDIT_MODE,
  CONTINENT_ORDER,
  EARN_NEAR,
  EARN_BULLSEYE,
  EARN_PINPOINT,
  EARN_NAMES,
  gameEls,
  get locations() { return state.locations; },
  get landmarks() { return state.landmarks; },
  findLocation,
  get passport() { return state.passport; },
  get passportDirty() { return passportDirty; },
  set passportScreenEl(value) { state.passportScreenEl = value; },
  set collectionsScreenEl(value) { state.collectionsScreenEl = value; },
  applyCardTier,
  buildPassportDots,
  continentOf,
  countryKey,
  flagForLocation,
  isVisited,
  localDateKey,
  passportLocation,
  landmarkShelf: landmarkPool,
  safeSetItem,
  storageError,
  tierOf,
  addAuditFlagButton,
  mountAuditBanner,
  async openTravelerProfile(trigger) {
    const { openProfileSheet } = await import('./account/sheet.js');
    await openProfileSheet(trigger);
  },
};
initPassportHome(passportHost);

// ---------------------------------------------------------------------------
// Expeditions (picker, progress, the round variant) live in
// src/modes/expeditions.js. Their picker styles, shared with the Blackout
// picker and the Survival hub, live in src/styles/game.css.
// ---------------------------------------------------------------------------


initExpeditions(modeHost);

// ---------------------------------------------------------------------------
// PvP challenges live in src/pvp/ (api, home, h2h, group, play). They reach
// main.js only through pvpHost; the round screen and the PvP timeout reveal
// are src/game/round.js, the reveal itself src/globe/reveal.js.
// ---------------------------------------------------------------------------
const pvpHost = {
  get gameMode() { return state.gameMode; },
  set gameMode(value) { state.gameMode = value; },
  set pendingGuess(value) { state.pendingGuess = value; },
  get locations() { return state.locations; },
  pvp,
  gameEls,
  pvpScreenEls,
  readJSON,
  writeJSON,
  createHomeButton,
  goHome,
  clearReveal,
  hideScreens,
  showRound,
  revealGuess,
  pvpRevealTimeout,
  clearPendingGuess,
  setGuessHint,
  showLockButton,
  shareResult,
  formatGameShare,
};
initPvpApi(pvpHost);
initPvpHome(pvpHost);
initPvpH2h(pvpHost);
initPvpGroup(pvpHost);
initPvpPlay(pvpHost);

const sharedModeOpeners = {
  blackout: showBlackoutPicker,
  survival: enterSurvival,
  'tap-country': () => startBorders(),
  landmarks: enterSurvival,
  trivia: startTrivia,
  challenge: showPvpHome,
};

function openSharedMode() {
  const params = new URLSearchParams(location.search);
  const areaId = params.get('area');
  if (areaId) {
    const entry = (state.landmarks || []).find((x) => x.id === areaId && x.kind === 'area' && Number(x.extentKm) > 0);
    if (entry) { survival.forced = entry; startSurvival(); return; }
  }
  const extentId = params.get('extent');
  if (extentId) {
    const entry = (state.landmarks || []).find((x) => x.id === extentId && x.kind === 'extent');
    if (entry) { survival.forced = entry; startSurvival(); return; }
  }
  const mode = params.get('mode');
  const opener = sharedModeOpeners[mode];
  if (!opener) return;
  opener();
  const url = new URL(location.href);
  url.searchParams.delete('mode');
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

// ---------------------------------------------------------------------------
// Passport page, Collections, postcard detail and shares: src/meta/passport.js
// ---------------------------------------------------------------------------
initAudit(passportHost);
initPassport(passportHost);

state.passport = readPassport();

Promise.all([locationsP, pinsP]).then(([data, pinsData]) => {
  state.locations = data;
  state.dailyPins = pinsData?.pins || {};
  auditFlagsLocationsLoaded();
  resetLocationIndex();
  buildCountryIndex();
  loadDaily();
  syncPassport();
  gameEls.play.disabled = false;
  syncDailyButton();
  gameEls.startStreak.textContent = streakText();
  gameEls.survivalEntry.disabled = false;
  syncBordersEntry();
  updateExpeditionEntry();
  passportEntry.disabled = false;
  collectionsEntry.disabled = false;
  if (isRecsHome) setupRecsHome();
  syncPackButton();
  // Challenge is hidden in the home markup itself for now (Sean, 2026-10-23):
  // the pvp-button carries the hidden attribute in index.html. The PvP code
  // and shared challenge links all stay live; only the home entry point is
  // hidden. Remove the attribute (and re-enable the button) to bring it back.
  if (pvpLinkInvite) (pvpLinkIsGroup ? openPvpGroupJoin : openPvpJoin)({ inviteToken: pvpLinkInvite });
  const dailyIntent = location.pathname === '/pin' ? 'pin' : location.pathname === '/sketch' ? 'sketch' : new URLSearchParams(location.search).get('intent');
  if (dailyIntent === 'pin' || dailyIntent === 'sketch') {
    history.replaceState(null, '', '/');
    openDailyIntent(dailyIntent);
  }
  window.__renderAuditFlags?.();
  if (window.__boot) window.__boot('locations loaded');
  loadJobDone('critical', 'locations');
}).catch((err) => {
  gameEls.play.disabled = true;
  gameEls.survivalEntry.disabled = true;
  if (window.__showErr) window.__showErr('LOCATIONS: ' + err.message);
  loadJobDone('critical', 'locations');
});
// Trivia targets come only from the self-contained trivia bank.
const triviaBankP = getJSON('assets/trivia-bank.json').then(triviaBankLoaded).catch((err) => {
  if (window.__showErr) window.__showErr('TRIVIA: ' + err.message);
});
getJSON('assets/expeditions.json').then(expeditionsLoaded).catch((err) => {
  gameEls.expeditionsEntry.disabled = true;
  if (window.__showErr) window.__showErr('EXPEDITIONS: ' + err.message);
});
getJSON('assets/weekly-expeditions.json').then(weeklyRoutesLoaded).catch((err) => {
  if (window.__showErr) window.__showErr('WEEKLY: ' + err.message);
});
// Landmarks: Expeditions stops, the merged Survival pool and the Passport's Landmarks shelf (state.js).
const extentsP = getJSON('assets/extents.json').then((data) => setExtentData(data));
// Optional and non-blocking: a missing manifest leaves ordinary Passport cards intact.
getJSON('assets/extent-postcards/manifest.json').then(setExtentPostcards).catch(() => {});
const landmarksP = Promise.all([getJSON('assets/locations-bank.json'), extentsP]).then(([data]) => {
  state.landmarks = Array.isArray(data) ? data : [];
  initExtentTest(modeHost);
  syncPassport();
  updateExpeditionEntry();
  syncPackButton();
}).catch((err) => {
  gameEls.expeditionsEntry.disabled = true;
  if (window.__showErr) window.__showErr('LANDMARKS: ' + err.message);
});
Promise.allSettled([locationsP, pinsP, countriesP, countryBandsP, statesP, landAreasP, triviaBankP, landmarksP, extentsP]).then(openSharedMode);
gameEls.play.disabled = true;
gameEls.survivalEntry.disabled = true;
bordersEntry.disabled = true;
gameEls.expeditionsEntry.disabled = true;
passportEntry.disabled = true;
collectionsEntry.disabled = true;
document.body.classList.add('game-start');
window.__canGuess = false;
window.__game = {
  start: startGame,
  next: nextRound,
  survival: startSurvival,
  survivalAgain: startSurvival,
  borders: startBorders,
  bordersHit,
  guess(lat, lng) {
    if (state.gameMode !== 'guess') throw new Error('A guess is not currently expected');
    state.activePin = (state.activePin + 1) % pins.length;
    pins[state.activePin].drop(latLngToVec3(lat, lng));
    if (borders.active) revealBorders({ lat, lng });
    else if (pvp.active) pvpSubmit({ lat, lng });
    else revealGuess({ lat, lng });
  },
  get state() {
    const item = state.gameMode === 'guess' || state.gameMode === 'reveal' ? currentItem() : null;
    return { mode: state.gameMode, daily: JSON.parse(JSON.stringify(state.daily)), selected: state.selected.map((x) => ({ ...x })), item: item && item.id, survival: { ...survival, item: survival.item && survival.item.id }, borders: { ...borders, bags: undefined } };
  },
  distanceKm,
  scoreGuess,
  postcardShareText,
};

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  state.elapsed += dt;

  if (pointers.size === 0 && !state.drawInk) {
    if (state.revealView) {
      state.yaw = damp(state.yaw, state.revealView.yaw, state.revealView.lambda || 4.8, dt);
      state.pitch = damp(state.pitch, state.revealView.pitch, state.revealView.lambda || 4.8, dt);
    }
    state.yaw += state.vYaw * dt;
    state.pitch += state.vPitch * dt;
    if (Math.abs(state.pitch) > PITCH_LIMIT) {
      state.pitch = clamp(state.pitch, -PITCH_LIMIT, PITCH_LIMIT);
      state.vPitch = 0;
    }
    const decay = Math.exp(-FRICTION * dt);
    state.vYaw *= decay;
    state.vPitch *= decay;

    // gentle idle drift on the Home Screen; cut on touch, eases back in
    // after a 7 s pause (any fling has long decayed by then)
    const idle = state.lastInteraction < 0 || performance.now() - state.lastInteraction > 7000;
    state.autoSpin = damp(state.autoSpin, idle && state.gameMode === 'start' ? AUTO_SPIN : 0, 0.8, dt);
    state.yaw += state.autoSpin * dt;
  }

  // Ease altitude in log space: map scale goes with altitude, so equal
  // ratios take equal time whether zooming in or out, deep or wide.
  // While pinching, fingers drive zoom directly with no damper tail.
  if (!state.drawInk) {
    if (pinch) state.dist = state.targetDist;
    else state.dist = 1 + Math.exp(damp(Math.log(state.dist - 1), Math.log(state.targetDist - 1), 9, dt));
  }
  const yawDifference = state.revealView ? Math.atan2(Math.sin(state.yaw - state.revealView.yaw), Math.cos(state.yaw - state.revealView.yaw)) : Infinity;
  if (state.revealArrival && state.revealView
    && Math.abs(yawDifference) < 0.005
    && Math.abs(state.pitch - state.revealView.pitch) < 0.005
    && Math.abs(state.dist - state.targetDist) < 0.01) {
    const onArrival = state.revealArrival;
    state.revealArrival = null;
    onArrival();
  }
  applyCameraNear();
  // Outlines float 0.002 above the globe so they never sink into its facets.
  // Near the ground that lift shows as parallax against the fill and pins, so
  // it shrinks with altitude (floor clears the 160x100 sphere's ~0.0003 sag).
  const outlineLift = clamp((state.dist - 1) * 0.006, 0.0004, 0.002);
  for (const m of outlineMeshes) m.scale.setScalar((1 + outlineLift) / m.userData.radius);
  camera.position.set(0, 0, state.dist);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  if (pointers.size > 0 && !state.drawInk) applyDrag();

  setGlobeQuaternion(globe, state.yaw, state.pitch);
  refreshDrawPreview();
  // parallax: same yaw/pitch model scaled down (a slerp toward the globe
  // quaternion takes the short way round and flips the sky at yaw = 180 deg)
  setGlobeQuaternion(stars, state.yaw * 0.12, state.pitch * 0.12);
  stars.material.uniforms.uTime.value = state.elapsed;

  updateLandReveal(dt);
  // each outline layer fades in on its own clock as it finishes loading
  for (const m of outlineMaterials) {
    if (m.userData.reveal >= 1) continue;
    m.userData.reveal = Math.min(1, m.userData.reveal + dt / 1.1);
    m.opacity = (1 - Math.pow(1 - m.userData.reveal, 3)) * (m.userData.baseOpacity ?? 1);
    if (m.userData.reveal === 1 && (m.userData.baseOpacity ?? 1) >= 1) {
      m.transparent = false; m.needsUpdate = true;
    }
  }
  updateSatellite(dt);
  syncBlackoutMask();
  updateCountryOutline(dt);

  // Keep roughly the same screen footprint, then add a restrained boost in
  // unusually wide reveal framings so the badge/checkmark do not disappear.
  const screenScale = (state.dist - 1) / Math.max(state.fitDist - 1, 0.1);
  const farT = smoothstep(clamp((state.dist - state.fitDist) / Math.max(14 - state.fitDist, 0.1), 0, 1));
  // Below SCENE_MIN_DIST the floor shrinks with altitude: pins hold the screen
  // size they had there instead of ballooning over the coast at deep zoom.
  const pinFloor = 0.22 * Math.min(1, (state.dist - 1) / (SCENE_MIN_DIST - 1));
  const pinScale = clamp(screenScale * (1 + 0.28 * farT), pinFloor, 6);
  // Runs before the pins so they can be sized for this frame's flight camera.
  updateTravelAnimation(dt, pinScale);
  const pinDt = dt * timeScale; // bullseye slow motion
  pins.forEach((p) => p.update(pinDt, state.elapsed, travelPinScale(p, pinScale)));
  correctPin.update(pinDt, state.elapsed, travelPinScale(correctPin, pinScale));
  updateReview(dt, pinScale);
  updateLineLabel();
  passportDots.visible = false; // disabled: no dots on landing page

  renderer.render(scene, camera);
  if (inset.bufs) {
    for (const b of inset.bufs) {
      if (b.awaitingFirstFrame) { traceMark('frame-presented', { gen: b.win?.gen }); b.awaitingFirstFrame = false; }
    }
  }
  requestAnimationFrame(frame);
}

// Tile cache worker (loading pass part 2): persists tiles across visits.
// It answers tile-host requests only and registration failure is silent -
// the game must never depend on the worker existing.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
window.__booted = true;
// ?trace=1 on-screen export (docs/zoom-diagnosis-astra.md §6/§7 stage 1,
// BRIEF-zoom-stage1.md): the owner tests on a phone with no tethered
// inspector, so window.__woeTrace.dump() alone is not a usable export path.
if (new URLSearchParams(location.search).get('trace') === '1') {
  const exportBtn = document.createElement('button');
  exportBtn.textContent = 'Export trace';
  exportBtn.style.cssText = 'position:fixed;bottom:env(safe-area-inset-bottom,8px);right:8px;z-index:99999;padding:8px 12px;font-size:12px;background:#111;color:#fff;border:1px solid #fff;border-radius:6px;opacity:0.85;';
  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(window.__woeTrace.dump())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `woe-trace-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
  document.body.appendChild(exportBtn);
}
if (window.__boot) window.__boot('ready');
// the boot screen stays up until the land fill is on the globe (revealGlobe)
renderLoad();
window.__audio = audio; // test hook: context state, live whoosh
if (ACCOUNTS_ENABLED) {
  setTimeout(async () => {
    // A Google sign-in round trip lands back here with a one-time code in
    // the URL fragment; trade it for a session before the sync below runs.
    const { consumeAuthReturn, isStandalonePwa } = await import('./account/sheet.js');
    await consumeAuthReturn().catch(() => false);
    const { isSignedIn } = await import('./account/session.js');
    // A friend invite link lands here carrying a pending token. Open the
    // account sheet so the invite is actually presented: signed in it shows
    // the add-friend prompt, signed out it shows sign-in with invite copy.
    // Nothing else opens the sheet on arrival, so without this the link
    // silently drops the player on the home screen.
    if (window.getPendingFriendToken?.()) {
      const { openAccountSheet } = await import('./account/sheet.js');
      await openAccountSheet().catch(() => {});
    } else if (!isSignedIn() && isStandalonePwa() && localStorage.getItem(PWA_SIGNIN_PROMPT_SEEN_KEY) === null) {
      // The installed PWA has its own storage, separate from any browser
      // tab, so a signed-out player here may already be signed in elsewhere.
      // Surface sign-in exactly once per install so that progress is not
      // silently left behind in the browser.
      try { localStorage.setItem(PWA_SIGNIN_PROMPT_SEEN_KEY, '1'); } catch { /* unavailable */ }
      const { openAccountSheet } = await import('./account/sheet.js');
      await openAccountSheet().catch(() => {});
    }
    if (!isSignedIn()) return;
    const { syncAccountProgress } = await import('./account/sync.js');
    syncAccountProgress().catch(() => {});
    const { flushPendingQueue } = await import('./account/friends.js');
    flushPendingQueue().catch(() => {});
  }, 0);
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    const { readAccountSession } = await import('./account/session.js');
    const session = readAccountSession();
    if (!session?.sessionToken || Date.now() - (session.lastSyncAt || 0) < 300000) return;
    const { syncAccountProgress } = await import('./account/sync.js');
    syncAccountProgress().catch(() => {});
  });
}
// test hook: read the view, or pin it for screenshots
window.__view = {
  globe,
  get yaw() { return state.yaw; },
  get pitch() { return state.pitch; },
  set(y, p) { state.yaw = y; state.pitch = p; state.vYaw = state.vPitch = state.autoSpin = 0; state.lastInteraction = performance.now() + 1e9; },
  get dist() { return state.dist; },
  zoom(d) { state.dist = state.targetDist = d; },
  pick(x, y) { // globe-local point under a screen point
    const h = sphereHit(x, y, new THREE.Vector3());
    return h && h.applyQuaternion(globe.quaternion.clone().invert()).toArray();
  },
  project(l) { // screen position of a globe-local point
    const v = new THREE.Vector3().fromArray(l).applyQuaternion(globe.quaternion).project(camera);
    return [((v.x + 1) / 2) * state.viewW, ((1 - v.y) / 2) * state.viewH];
  },
};
requestAnimationFrame(() => {
  canvas.classList.add('ready');
  hud.classList.add('ready');
  frame();
});
