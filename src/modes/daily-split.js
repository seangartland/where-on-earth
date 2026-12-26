import { localDateKey } from '../core/format.js';
import { readJSON } from '../core/storage.js';
import { GAME_KEY, STREAK_KEY } from '../core/config.js';
import { drawSessionTotal, openDailySketch, openPastDailySketch, prefetchPastSketch, readLocalDailyDrawSession } from './daily-draw.js';

export function pinState() {
  const daily = readJSON(GAME_KEY);
  if (!daily || daily.date !== localDateKey()) return 'Not played yet';
  const finished = (daily.results || []).filter(Boolean);
  const score = finished.reduce((sum, result) => sum + (Number(result.score) || 0), 0);
  if (!daily.complete) {
    if (!finished.length) return 'Not played yet';
    return `In progress · ${finished.length} of 5 · ${score.toLocaleString()} pts`;
  }
  return `Played · ${score.toLocaleString()} pts`;
}

export function sketchState() {
  const session = readLocalDailyDrawSession(localDateKey());
  if (!session || (!session.completedAt && !session.completed_at && !session.completed && !session.complete)) return 'Not played yet';
  return `Played · ${drawSessionTotal(session).toLocaleString()} pts`;
}

function streakCopy() {
  const count = Number(readJSON(STREAK_KEY)?.count) || 0;
  return count ? `🔥 ${count} day streak` : '🔥 Start a streak';
}

const pinVisual = `<img class="daily-split__img" src="assets/daily-split/pin.jpg" alt="" aria-hidden="true">`;
const sketchVisual = `<img class="daily-split__img" src="assets/daily-split/sketch.jpg" alt="" aria-hidden="true">`;

let splitEls = null;
let sketchLoading = false;
let sketchNote = ''; // '' normally; the loading or error line while a launch is in flight or failed

function syncSketchControl() {
  if (!splitEls) return;
  const { sketch, sketchSmall } = splitEls;
  sketchSmall.textContent = sketchLoading ? 'Loading Sketch…' : (sketchNote || sketchState());
  sketch.disabled = sketchLoading;
  sketch.toggleAttribute('aria-busy', sketchLoading);
  sketch.setAttribute('aria-label', `Play Sketch, ${sketchLoading ? 'Loading Sketch' : (sketchNote || sketchState())}`);
}

// The one place the home split's played state and streak are written, so
// returning home (openNewDaily, goHome) refreshes them without a reload.
export function refreshDailySplit() {
  if (!splitEls) return;
  splitEls.streak.textContent = streakCopy();
  splitEls.pinSmall.textContent = pinState();
  splitEls.pin.setAttribute('aria-label', `Play Pin, ${pinState()}`);
  syncSketchControl();
}

// Direct Sketch launch, no middle screen: the draw pool loads as it did from
// as it always has, openDailySketch starts, resumes, or reviews today's session,
// and a failure stays visible on the home control instead of bouncing away.
export async function launchDailySketch() {
  if (sketchLoading) return;
  sketchLoading = true;
  sketchNote = '';
  syncSketchControl();
  try {
    const { getDrawPool, setYesterdaySketchImpl } = await import('./draw-mode.js');
    setYesterdaySketchImpl(({ date, targets }) => openPastDailySketch({ date, targets, onLeave: launchDailySketch }), prefetchPastSketch);
    await openDailySketch({ date: localDateKey(), targets: await getDrawPool() });
  } catch (error) {
    sketchNote = `Could not open Sketch: ${error?.code || error?.message || 'unknown error'}. Tap to retry.`;
  } finally {
    sketchLoading = false;
    syncSketchControl();
  }
}

export function setupDailySplit({ onPin } = {}) {
  const play = document.getElementById('play-button');
  if (!play || document.querySelector('.daily-split')) return;
  const split = document.createElement('section');
  split.className = 'daily-split';
  split.setAttribute('aria-label', 'Daily games');
  split.innerHTML = `<p class="daily-split__streak">${streakCopy()}</p><button type="button" class="daily-split__half daily-split__pin" aria-label="Play Pin, ${pinState()}"><span class="daily-split__visual">${pinVisual}</span><span class="daily-split__info"><b>Pin</b><small>${pinState()}</small></span></button><button type="button" class="daily-split__half daily-split__sketch" aria-label="Play Sketch, ${sketchState()}"><span class="daily-split__visual">${sketchVisual}</span><span class="daily-split__info"><b>Sketch</b><small aria-live="polite">${sketchState()}</small></span></button>`;
  play.hidden = true;
  play.after(split);
  splitEls = {
    streak: split.querySelector('.daily-split__streak'),
    pin: split.querySelector('.daily-split__pin'),
    pinSmall: split.querySelector('.daily-split__pin small'),
    sketch: split.querySelector('.daily-split__sketch'),
    sketchSmall: split.querySelector('.daily-split__sketch small'),
  };
  splitEls.pin.addEventListener('click', () => onPin?.());
  splitEls.sketch.addEventListener('click', () => launchDailySketch());
}
