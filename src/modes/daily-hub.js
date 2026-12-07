import { DAILY_HUB_FLAGSHIP } from '../core/config.js';
import { formatDailyDate, localDateKey } from '../core/format.js';
import { readJSON } from '../core/storage.js';
import { STREAK_KEY } from '../core/config.js';
import { fetchSketchSession, readSketchLastSave, sketchState, openDailySketch } from './daily-draw.js';

export function pinState(daily, today = localDateKey()) {
  if (daily?.complete && daily.date === today) {
    return { kind: 'complete', rounds: 5, total: (daily.results || []).reduce((sum, result) => sum + (Number(result.score) || 0), 0) };
  }
  const rounds = Array.isArray(daily?.results) && daily?.date === today ? daily.results.length : 0;
  return rounds ? { kind: 'progress', rounds, total: 0 } : { kind: 'new', rounds: 0, total: 0 };
}

// The worker owns the flip decision (trailing 14-day sessions, Monday
// evaluation, 10% hysteresis); the hub only reads the result. Any read
// failure, missing data, or malformed value falls back to Pin.
export async function fetchFlagship() {
  try {
    const { accountApi } = await import('../account/api.js');
    const response = await accountApi('/v1/daily/flagship');
    return response?.flagship === 'sketch' ? 'sketch' : DAILY_HUB_FLAGSHIP;
  } catch {
    return DAILY_HUB_FLAGSHIP;
  }
}

export function dailyHubModel({ pin, sketch, streak, flagship = DAILY_HUB_FLAGSHIP }) {
  const kept = pin.kind === 'complete' || sketch.kind === 'complete';
  const games = [
    { id: flagship === 'sketch' ? 'sketch' : 'pin', name: flagship === 'sketch' ? 'Sketch' : 'Pin', emoji: flagship === 'sketch' ? '✍️' : '📍', state: flagship === 'sketch' ? sketch : pin, flagship: true },
    { id: flagship === 'sketch' ? 'pin' : 'sketch', name: flagship === 'sketch' ? 'Pin' : 'Sketch', emoji: flagship === 'sketch' ? '📍' : '✍️', state: flagship === 'sketch' ? pin : sketch, flagship: false },
  ];
  return { games, kept, streak: Number(streak?.count) || 0 };
}

function stateCopy(state) {
  if (state.kind === 'complete') return `Completed · ${state.total.toLocaleString()} points`;
  if (state.kind === 'progress') return `Round ${state.rounds + 1} of 5`;
  return 'Not started · 5 rounds';
}

function syncCopy(state) {
  if (!state.deviceOnly) return '';
  return state.saveNote ? `Saved on this device only · ${state.saveNote}` : 'Saved on this device only';
}

function actionCopy(state) {
  if (state.kind === 'complete') return 'Review';
  return state.kind === 'progress' ? 'Resume' : 'Play';
}

export function createDailyHub({ state, startPin, reviewPin }) {
  const screen = document.createElement('section');
  screen.className = 'screen daily-hub-screen';
  screen.hidden = true;
  screen.innerHTML = `
    <article class="daily-hub glass">
      <button type="button" class="icon-close daily-hub-close" aria-label="Back to home">×</button>
      <h2 class="daily-hub-title">Daily</h2>
      <p class="eyebrow daily-hub-date"></p>
      <div class="daily-hub-streak"><b></b><span></span></div>
      <div class="daily-hub-cards"></div>
    </article>`;
  document.getElementById('game').append(screen);

  const date = screen.querySelector('.daily-hub-date');
  const streak = screen.querySelector('.daily-hub-streak');
  const cards = screen.querySelector('.daily-hub-cards');
  screen.querySelector('.daily-hub-close').addEventListener('click', () => screen.dispatchEvent(new CustomEvent('daily-hub-close')));

  // Play, Resume, and Review are all the same call: openDailySketch loads
  // whatever session is stored for today and starts, continues, or (once
  // all five rounds are in) immediately shows it as already complete.
  async function openSketch() {
    screen.hidden = true;
    try {
      const { getDrawPool } = await import('./draw-mode.js');
      await openDailySketch({ date: localDateKey(), targets: getDrawPool() });
    } catch {
      screen.hidden = false; // Draw pool not loaded yet; stay on the hub.
    }
  }

  async function render() {
    const today = localDateKey();
    let sketch = { kind: 'new', rounds: 0, total: 0 };
    try { sketch = sketchState(await fetchSketchSession(today), readSketchLastSave(today)); } catch { /* Local Sketch records remain available offline. */ }
    const flagship = await fetchFlagship();
    const model = dailyHubModel({ pin: pinState(state.daily, today), sketch, streak: readJSON(STREAK_KEY), flagship });
    date.textContent = formatDailyDate(today);
    streak.classList.toggle('is-kept', model.kept);
    streak.querySelector('b').textContent = model.streak ? `${model.streak} day streak` : 'Start a streak';
    streak.querySelector('span').textContent = model.kept ? '✓ Kept for today' : 'Complete either game today';
    cards.replaceChildren(...model.games.map((game) => {
      const card = document.createElement('article');
      card.className = `daily-hub-card ${game.id}${game.flagship ? ' is-flagship' : ''}${game.state.kind === 'complete' ? ' is-complete' : ''}`;
      card.innerHTML = `<div><p class="daily-hub-game">${game.emoji} ${game.name}</p><p class="daily-hub-state">${stateCopy(game.state)}</p>${syncCopy(game.state) ? `<p class="daily-hub-sync">${syncCopy(game.state)}</p>` : ''}</div><button type="button" class="daily-hub-action">${actionCopy(game.state)}</button>`;
      card.querySelector('button').addEventListener('click', () => {
        if (game.id === 'pin') (game.state.kind === 'complete' ? reviewPin : startPin)();
        else openSketch();
      });
      return card;
    }));
  }

  return { screen, render, openSketch };
}
