import { localDateKey } from '../core/format.js';
import { readJSON } from '../core/storage.js';
import { GAME_KEY, STREAK_KEY } from '../core/config.js';

function pinState() {
  const daily = readJSON(GAME_KEY);
  if (!daily || daily.date !== localDateKey() || !daily.complete) return 'Not played yet';
  const score = (daily.results || []).reduce((sum, result) => sum + (Number(result.score) || 0), 0);
  return `Played · ${score.toLocaleString()} pts`;
}

function sketchState() {
  const session = readJSON('where-on-earth-daily-draw-v1');
  if (!session || session.date !== localDateKey() || (!session.completedAt && !session.completed)) return 'Not played yet';
  return `Played · ${(Number(session.total) || 0).toLocaleString()} pts`;
}

function streakCopy() {
  const count = Number(readJSON(STREAK_KEY)?.count) || 0;
  return count ? `🔥 ${count} day streak` : '🔥 Start a streak';
}

const pinVisual = `<img class="daily-split__img" src="assets/daily-split/pin.jpg" alt="" aria-hidden="true">`;
const sketchVisual = `<img class="daily-split__img" src="assets/daily-split/sketch.jpg" alt="" aria-hidden="true">`;

export function setupDailySplit() {
  const play = document.getElementById('play-button');
  if (!play || document.querySelector('.daily-split')) return;
  const split = document.createElement('section');
  split.className = 'daily-split';
  split.setAttribute('aria-label', 'Daily games');
  split.innerHTML = `<p class="daily-split__streak">${streakCopy()}</p><a class="daily-split__half daily-split__pin" href="/pin" aria-label="Play Pin, ${pinState()}"><span class="daily-split__visual">${pinVisual}</span><span class="daily-split__info"><b>Pin</b><small>${pinState()}</small></span></a><a class="daily-split__half daily-split__sketch" href="/sketch" aria-label="Play Sketch, ${sketchState()}"><span class="daily-split__visual">${sketchVisual}</span><span class="daily-split__info"><b>Sketch</b><small>${sketchState()}</small></span></a>`;
  play.hidden = true;
  play.after(split);
}
