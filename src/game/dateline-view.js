// The Yesterday group of the Friends card, drawn into a host that holds
// `.friends-yesterday-head` and `.friends-yesterday-list`. Shared by the Pin
// results card and the Sketch standings so both games treat yesterday the same
// way. Scores only: no avatars, no pin chips, no camera flights, no taps.
import { localYesterday } from '../core/format.js';
import { datelineHeader, friendDatelineLine, yesterdayGroup } from './dateline.js';

export function yesterdayKey(todayKey) {
  return localYesterday(new Date(`${todayKey}T12:00:00`));
}

// Fills the host from a day summary and shows or hides it. Returns whether the
// group is showing. The host stays hidden unless the viewer finished
// yesterday and at least one friend has a result for it.
export function paintYesterday(host, dateKey, day, onOpen = null) {
  const rows = yesterdayGroup(day);
  if (!host) return false;
  if (!rows) { host.hidden = true; host.querySelector('.friends-yesterday-list')?.replaceChildren(); return false; }
  if (onOpen) makeOpenable(host, onOpen);
  host.querySelector('.friends-yesterday-head').textContent = datelineHeader('Yesterday', dateKey);
  host.querySelector('.friends-yesterday-list').replaceChildren(...rows.map((entry) => {
    const li = document.createElement('li');
    li.className = `friends-yesterday-row${entry.you ? ' you' : ''}`;
    li.append(
      Object.assign(document.createElement('span'), { className: 'fy-rank', textContent: `${entry.rank}.` }),
      Object.assign(document.createElement('span'), { className: 'fy-name', textContent: entry.name }),
      Object.assign(document.createElement('span'), { className: 'fy-score', textContent: entry.total.toLocaleString() }),
    );
    return li;
  }));
  host.hidden = false;
  return true;
}

// The group opens yesterday's own review: the whole group is the tap target,
// and a real "View" button in its header row is the visible, focusable
// affordance. `onOpen` resolves false when the review could not be opened; the
// group then says so quietly and stays as it was. The handler is replaced on
// every paint (host.openYesterday) and wired to the host once.
function makeOpenable(host, onOpen) {
  host.openYesterday = onOpen;
  host.classList.add('is-openable');
  let button = host.querySelector('.friends-yesterday-open');
  if (!button) {
    button = Object.assign(document.createElement('button'), { type: 'button', className: 'friends-yesterday-open', textContent: 'View' });
    button.setAttribute('aria-label', "Open yesterday's rounds");
    host.append(button);
  }
  if (host.dataset.openWired) return;
  host.dataset.openWired = '1';
  host.addEventListener('click', async (event) => {
    if (host.dataset.busy === '1') return;
    event.stopPropagation(); // the results card behind it opens today's review on a tap outside
    host.dataset.busy = '1';
    host.setAttribute('aria-busy', 'true');
    host.querySelector('.friends-yesterday-note')?.remove();
    let opened = false;
    try { opened = (await host.openYesterday?.()) !== false; } catch { opened = false; }
    host.removeAttribute('aria-busy');
    delete host.dataset.busy;
    if (opened) return;
    const note = Object.assign(document.createElement('p'), { className: 'friends-yesterday-note', textContent: "Couldn't open yesterday. Try again." });
    note.setAttribute('role', 'status');
    host.append(note);
  });
}

const LINE_GAMES = [['pin', 'Pin'], ['sketch', 'Sketch']];

// The Friends page's day summaries, most recent first, per game:
// { pin: [{ dateKey, day }, ...], sketch: [...] } for today and yesterday.
// Each request goes through the worker's spoiler rule, so a date the viewer
// has not finished simply comes back with no friends.
export async function loadFriendLineDays(todayKey) {
  const { fetchDayResults } = await import('../account/friends.js');
  const keys = [todayKey, yesterdayKey(todayKey)];
  const out = {};
  await Promise.all(LINE_GAMES.map(async ([game]) => {
    out[game] = await Promise.all(keys.map(async (dateKey) => ({ dateKey, day: await fetchDayResults(game, dateKey) })));
  }));
  return out;
}

// One small ink line per game on each friend row: that friend's score on the
// most recent of today and yesterday that both players finished. No line when
// there is none; no "hasn't played" text.
export function paintFriendLines(root, days) {
  if (!root || !days) return;
  root.querySelectorAll('.friend-page-item').forEach((item) => {
    const identity = item.querySelector('.traveler-identity');
    if (!identity) return;
    identity.querySelectorAll('.friend-dateline').forEach((node) => node.remove());
    for (const [game, label] of LINE_GAMES) {
      const line = friendDatelineLine(item.dataset.friendId, days[game]);
      if (!line) continue;
      const el = document.createElement('span');
      el.className = 'friend-dateline';
      el.dataset.game = game;
      el.textContent = `${label} ${line.text}`;
      identity.append(el);
    }
  });
}

// Fetches yesterday for one game and paints it. A failed fetch leaves the
// group hidden: yesterday is an extra, never a reason to disturb the card.
export async function loadYesterday(host, game, todayKey, onOpen = null) {
  const dateKey = yesterdayKey(todayKey);
  const { fetchDayResults } = await import('../account/friends.js');
  const day = await fetchDayResults(game, dateKey);
  return { shown: paintYesterday(host, dateKey, day, onOpen), day };
}
