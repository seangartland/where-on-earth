// Daily Sketch result friends are deliberately independent of the result
// screen. Lane 3 supplies the completed-friend summary and callbacks that
// paint the globe and score card; this module owns only the chip interaction.
import { accountApi } from '../account/api.js';
import { createFriendPinToggle } from '../account/friend-pin.js';
import { isSignedIn, readAccountSession } from '../account/session.js';
import { friendDrawInkColor } from '../game/draw-ink.js';
import { contrastTextColor } from '../account/seal-palette.js';
import { assignRevealLineStyles } from '../game/draw-line-styles.js';

function number(value) { return Number(value) || 0; }

function roundFor(friend, slot) {
  return friend?.rounds?.find((round) => Number(round.slot) === Number(slot)) || null;
}

// A friend's round is comparable only when it was drawn against the same
// target. Days dealt differently (BRIEF-SKETCH-REPEAT.md) put the same
// target at different slots for different players, so pairing is by
// target, not by slot: the friend's round for this target is the
// comparable one wherever it sits in their day. A summary round without
// a targetId (older worker) pairs by slot and is checked again when its
// drawing is fetched. One rule, shared by the round strip and the standings,
// for a friend's day and your own alike.
export function roundForTarget(person, slot, targetId = null) {
  return targetId
    ? person?.rounds?.find((item) => item.targetId === targetId)
      || person?.rounds?.find((item) => !item.targetId && Number(item.slot) === Number(slot))
      || null
    : roundFor(person, slot);
}

export function drawFriendRows(friends = [], slot, targetId = null) {
  return friends
    .map((friend, index) => {
      const round = roundForTarget(friend, slot, targetId);
      if (!round) return null;
      return {
        ...friend,
        score: number(round.total),
        roundSlot: Number(round.slot),
        completedAt: number(friend.completedAt ?? friend.completed_at),
        index,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.completedAt - b.completedAt || a.index - b.index);
}

export function drawFriendStripState(friends, slot, targetId = null) {
  const rows = drawFriendRows(friends, slot, targetId);
  return rows.length ? { kind: 'chips', rows } : { kind: 'empty', rows: [] };
}

export function shouldInviteDrawFriends(friends = []) { return !friends.length; }

export function drawFriendSummaryRows(friends = []) {
  return friends
    .filter((friend) => friend.played === true)
    .sort((a, b) => number(b.total) - number(a.total) || number(a.completedAt) - number(b.completedAt));
}

export function drawFriendSummaryState(friends = []) {
  const rows = drawFriendSummaryRows(friends);
  return rows.length ? { kind: 'chips', rows } : { kind: 'empty', rows: [] };
}

// The standings (Option 1, Sean 2026-12-14): every player who completed
// today ranked by total, You included, winner first. A row carries its five
// round scores in round order, aligned to the day's targets: every round
// pairs by target where the summary carries one (roundForTarget), so a
// differently dealt day still lines up column for column. Only completed players are
// ranked: `friends` is the completed-friend summary, and a friend without a
// comparable round for a slot shows a dash there, never a zero. Ties break
// like the round strip: the earlier finisher first, You first on a tie with
// a friend. Each round's best score is flagged for the mockup's highlight.
export function drawStandingsRows({ own = null, friends = [], targets = [] } = {}) {
  const rows = [];
  if (own) {
    rows.push({
      you: true, name: own.displayName || 'You', seal: own.seal || { initials: 'Y' },
      total: number(own.total), completedAt: number(own.completedAt),
      rounds: targets.map((targetId, slot) => {
        const round = roundForTarget(own, slot, targetId);
        return round ? number(round.total) : null;
      }),
    });
  }
  for (const [index, friend] of friends.entries()) {
    if (friend.played === false) continue;
    rows.push({
      friendId: friend.friendId, you: false,
      name: friend.displayName || friend.name || 'Friend', seal: friend.seal || {},
      total: number(friend.total), completedAt: number(friend.completedAt ?? friend.completed_at), index,
      rounds: targets.map((targetId, slot) => {
        const round = roundForTarget(friend, slot, targetId);
        return round ? number(round.total) : null;
      }),
    });
  }
  rows.sort((a, b) => b.total - a.total
    || Number(b.you) - Number(a.you)
    || (a.completedAt || Infinity) - (b.completedAt || Infinity)
    || (a.index ?? -1) - (b.index ?? -1));
  const best = targets.map((_, slot) => Math.max(...rows.map((row) => row.rounds[slot] ?? -1)));
  return rows.map((row, rank) => ({ ...row, rank: rank + 1, best: row.rounds.map((score, slot) => score !== null && score === best[slot]) }));
}

export function createDrawFriendSelection() {
  let selectedFriendId = null;
  return {
    get selectedFriendId() { return selectedFriendId; },
    select(friendId) {
      selectedFriendId = !friendId || selectedFriendId === friendId ? null : friendId;
      return selectedFriendId;
    },
    reset() { selectedFriendId = null; },
  };
}

// The fetched friend round may be swapped in only when the worker names the
// same target the player's round was drawn against.
export function friendRoundMatchesTarget(response, targetId) {
  return !targetId || response?.targetId === targetId;
}

export async function fetchDrawFriendRound(date, friendId, slot, targetId = null) {
  if (!isSignedIn()) return null;
  const token = readAccountSession()?.sessionToken;
  const query = new URLSearchParams({ date, friendId, slot: String(slot) });
  if (targetId) query.set('target', targetId);
  return accountApi(`/v1/daily/draw/friend-round?${query}`, { token });
}

function initial(friend) {
  return (friend?.seal?.initials || friend?.displayName || friend?.name || '?').trim().slice(0, 1).toUpperCase() || '?';
}

// A chip's ink (results screen only) rings its seal and, when selected,
// its border: the same color the swapped-in drawing is painted in.
function button(row, selected, onClick, loading = false, ink = null) {
  const chip = Object.assign(document.createElement('button'), {
    type: 'button', className: `draw-friend-chip${ink ? ' has-ink' : ''}${selected ? ' is-selected' : ''}${loading ? ' is-loading' : ''}`,
  });
  if (ink) chip.setAttribute('style', `--ink:${ink};--seal-text:${contrastTextColor(ink)}`);
  chip.setAttribute('aria-pressed', String(selected));
  chip.disabled = loading;
  chip.append(
    Object.assign(document.createElement('span'), { className: 'draw-friend-seal', textContent: initial(row) }),
    Object.assign(document.createElement('span'), { className: 'draw-friend-name', textContent: chipName(row) }),
    Object.assign(document.createElement('b'), { textContent: loading ? 'Loading…' : row.played === false ? 'Not played' : number(row.score).toLocaleString() }),
  );
  chip.addEventListener('click', onClick);
  return chip;
}

function chipName(row) { return row.you ? 'You' : (row.displayName || row.name || 'Friend'); }

// The results screen ranks the player's own chip in place among the
// friends by this round's score (MOCKUP-RESULTS.html), You first on a tie.
export function rankedRoundChips(rows, own) {
  const ranked = [...rows];
  const at = ranked.findIndex((row) => number(row.score) <= number(own.score));
  ranked.splice(at < 0 ? ranked.length : at, 0, own);
  return ranked;
}

// Six chips inline, counting You; past that, a "+N more" chip opens the
// full list. You always stays inline, in rank order at the end if it
// ranks below the window.
export const RESULT_CHIPS_INLINE = 6;

export function chipStripLayout(ranked, inline = RESULT_CHIPS_INLINE) {
  if (ranked.length <= inline) return { inline: ranked, more: [] };
  let shown = ranked.slice(0, inline);
  const you = ranked.find((row) => row.you);
  if (you && !shown.includes(you)) shown = [...ranked.slice(0, inline - 1), you];
  return { inline: shown, more: ranked.filter((row) => !shown.includes(row)) };
}

// The reveal and results globes show every drawing of the round at once
// (Sean, 2026-12-10), capped at the six-inline chip window (Sean,
// 2026-12-14): the painted set is the chip window, so it reuses the strip's
// rank order and its You-always-in rule instead of a second window rule. The
// top-friends pin list fills that window first (BRIEF-TOP-FRIENDS-PICKER.md):
// You are always in, pinned friends who played this round follow in pin-list
// order, then score rank fills the rest; a pinned friend who did not play
// takes no slot and passes it to the next ranked player. A selected friend
// outside the window is pinned in place of the window's lowest-priority
// person who is not You, so their drawing paints from the "+N more" sheet
// while You stays in and the cap stays six. Pure: `people` are the own entry
// ({ you: true }) and each loaded friend in rank order; `topFriendIds` is the
// stored pin list; the selected layer is last so it paints on top.
export function roundDrawingLayers(people, selectedFriendId = null, ownInitials = null, topFriendIds = []) {
  const drawable = people.filter((person) => person.points?.length && person.ink);
  const own = drawable.find((person) => person.you) || null;
  const others = drawable.filter((person) => !person.you);
  const ranked = own
    ? rankedRoundChips(others, own).filter((person) => !person.you)
    : [...others];
  const pinned = [];
  for (const friendId of topFriendIds || []) {
    const person = others.find((entry) => entry.friendId === friendId);
    if (person && !pinned.includes(person)) pinned.push(person);
  }
  const priority = [...pinned, ...ranked.filter((person) => !pinned.includes(person))];
  const window = own
    ? [own, ...priority.slice(0, RESULT_CHIPS_INLINE - 1)]
    : priority.slice(0, RESULT_CHIPS_INLINE);
  const selected = others.find((person) => person.friendId === selectedFriendId);
  if (selected && !window.includes(selected)) {
    const drop = window.map((person) => !person.you).lastIndexOf(true);
    if (drop >= 0) window[drop] = selected; else window.push(selected);
  }
  const layers = drawable
    .filter((person) => window.includes(person))
    .map((person) => ({
      key: person.you ? 'you' : person.friendId,
      points: person.points,
      color: person.ink,
      textColor: contrastTextColor(person.ink),
      initials: person.you ? (ownInitials || 'Y') : initial(person),
      selected: person.you ? !selectedFriendId : person.friendId === selectedFriendId,
    }))
    .sort((a, b) => Number(a.selected) - Number(b.selected));
  return assignRevealLineStyles(layers);
}

// Mount underneath Lane 3's globe/card. `ownRound` is the local round record;
// `friends` is its completed-friend summary. No request happens at mount.
// The live reveal mounts it plain (own chip first). The results screen
// passes `ranked` with inks: You ranked in place, each chip in its seal
// colour, and a "+N more" sheet (appended to `sheetHost`) past six chips.
// With `renderAll` (the live reveal and the results screen) every played
// friend's round is fetched at mount and painted with yours; a chip then
// only changes the highlight. `reframeOnLoad` false paints the mount-time
// arrivals without moving the camera (the reveal has just framed truth and
// your drawing); chip taps still reframe. destroy() cancels: nothing fetched
// for this round paints after it.
export function mountDrawFriendChips({ host, date, slot, targetId = null, ownRound, friends = [], renderDrawing, renderAll, renderScores, onInvite, fetchRound = fetchDrawFriendRound, ranked = false, ownInk = null, sheetHost = null, targetName = '', reframeOnLoad = true }) {
  const selection = createDrawFriendSelection();
  const strip = document.createElement('section');
  strip.className = 'draw-friends';
  strip.setAttribute('aria-label', 'Friends this round');
  let rows = drawFriendRows(friends, slot, targetId);
  const own = { you: true, score: number(ownRound?.total), displayName: 'You', seal: { initials: 'Y' } };
  let loadingId = null;
  let sheet = null;
  let destroyed = false;
  const loaded = new Map(); // friendId -> fetched round response, this round only
  const inkOf = (row, payload = row) => {
    if (row.you) return ranked ? ownInk : null;
    return friendDrawInkColor(payload?.seal ? payload : row);
  };
  const who = (row, payload) => ({ name: chipName(row), ink: inkOf(row, payload) });

  const showOwn = () => {
    if (renderAll) paintAll(); else renderDrawing?.(ownRound?.points || [], ownRound, inkOf(own));
    renderScores?.(ownRound, who(own));
  };
  const pickOwn = () => { selection.select(null); showOwn(); render(); };
  const pick = async (row) => {
    const selected = selection.select(row.friendId);
    if (!selected) { showOwn(); render(); return; }
    loadingId = row.friendId;
    render();
    try {
      const response = loaded.get(row.friendId) || await fetchRound(date, row.friendId, row.roundSlot ?? slot, targetId);
      if (destroyed || selection.selectedFriendId !== row.friendId) return;
      if (!friendRoundMatchesTarget(response, targetId)) {
        // A different target at this slot: not comparable, so the
        // player's own drawing stays and the chip leaves the strip.
        rows = rows.filter((item) => item.friendId !== row.friendId);
        throw new Error('Friend round is a different target');
      }
      const round = response?.round || response;
      if (!round) throw new Error('Friend round unavailable');
      if (renderAll) { loaded.set(row.friendId, response); paintAll(); } else renderDrawing?.(round?.points || [], round, inkOf(row, response));
      renderScores?.(round, who(row, response));
    } catch {
      if (destroyed) return;
      selection.reset();
      showOwn();
    } finally {
      loadingId = null;
      if (!destroyed) render();
    }
  };
  const people = () => [
    { ...own, points: ownRound?.points || [], ink: ownInk },
    ...rows.flatMap((row) => {
      const response = loaded.get(row.friendId);
      const round = response?.round || response;
      return round?.points?.length ? [{ ...row, points: round.points, ink: inkOf(row, response) }] : [];
    }),
  ];
  // `reframe` false repaints the layers without moving the camera.
  const paintAll = (reframe = true) => renderAll?.(people(), selection.selectedFriendId, reframe);

  // Every friend who drew this round's target, fetched once. The camera
  // moves only when the all-view (You selected) gains drawings, and only if
  // this mount reframes on load; with a friend selected the late arrivals
  // just appear, quiet.
  const loadAll = async () => {
    if (!renderAll || !rows.length) return;
    const settled = await Promise.all(rows.map(async (row) => [row, await fetchRound(date, row.friendId, row.roundSlot ?? slot, targetId).catch(() => null)]));
    if (destroyed) return;
    let added = 0;
    for (const [row, response] of settled) {
      if (!response || !friendRoundMatchesTarget(response, targetId) || loaded.has(row.friendId)) continue;
      loaded.set(row.friendId, response); added++;
    }
    if (added) paintAll(reframeOnLoad && !selection.selectedFriendId && loadingId === null);
  };
  const isOn = (row) => (row.you ? !selection.selectedFriendId : selection.selectedFriendId === row.friendId);
  const chipFor = (row) => button(row, isOn(row), () => (row.you ? pickOwn() : pick(row)), !row.you && loadingId === row.friendId, inkOf(row));

  const closeSheet = () => { sheet?.remove(); sheet = null; };
  const openSheet = (list) => {
    closeSheet();
    sheet = document.createElement('div');
    sheet.className = 'draw-sheet-layer';
    const scrim = Object.assign(document.createElement('button'), { type: 'button', className: 'draw-sheet-scrim' });
    scrim.setAttribute('aria-label', 'Close');
    scrim.addEventListener('click', closeSheet);
    const panel = Object.assign(document.createElement('section'), { className: 'draw-sheet glass' });
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', `Everyone who drew ${targetName || 'this round'}`);
    const close = Object.assign(document.createElement('button'), { type: 'button', className: 'icon-close draw-sheet-close', textContent: '×' });
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeSheet);
    const title = Object.assign(document.createElement('p'), { className: 'draw-sheet-title', textContent: `${targetName ? `${targetName} · ` : ''}everyone who drew it today (${list.length})` });
    const items = Object.assign(document.createElement('ol'), { className: 'draw-sheet-list' });
    list.forEach((row, index) => {
      const item = Object.assign(document.createElement('button'), { type: 'button', className: `draw-sheet-row${isOn(row) ? ' is-on' : ''}` });
      const ink = inkOf(row);
      if (ink) item.setAttribute('style', `--ink:${ink}`);
      item.append(
        Object.assign(document.createElement('span'), { className: 'draw-sheet-rank', textContent: String(index + 1) }),
        Object.assign(document.createElement('span'), { className: 'draw-friend-seal', textContent: initial(row) }),
        Object.assign(document.createElement('span'), { className: 'draw-sheet-name', textContent: chipName(row) }),
        Object.assign(document.createElement('b'), { textContent: number(row.score).toLocaleString() }),
      );
      item.addEventListener('click', () => {
        closeSheet();
        if (isOn(row)) return; // already shown: picking it again only closes
        if (row.you) pickOwn(); else pick(row);
      });
      const entry = document.createElement('li');
      entry.className = 'draw-sheet-item';
      entry.append(item);
      // The sheet and Passport Friends share this one pin toggle; a write
      // repaints the current view's window under the new fill rule.
      const pin = row.you ? null : createFriendPinToggle(row.friendId, { onChange: () => { if (!destroyed) paintAll(); } });
      if (pin) entry.append(pin);
      items.append(entry);
    });
    panel.append(close, title, items);
    sheet.append(scrim, panel);
    sheetHost?.append(sheet);
  };

  const render = () => {
    strip.replaceChildren();
    if (!rows.length) {
      strip.append(Object.assign(document.createElement('p'), { className: 'draw-friends-empty', textContent: 'No friends have played this round yet' }));
      if (shouldInviteDrawFriends(friends)) {
        const invite = Object.assign(document.createElement('button'), { type: 'button', className: 'text-button draw-friends-invite', textContent: 'Invite friends' });
        invite.addEventListener('click', () => onInvite?.());
        strip.append(invite);
      }
      return;
    }
    const title = Object.assign(document.createElement('p'), { className: 'draw-friends-title', textContent: 'Friends this round · tap to compare' });
    const chips = Object.assign(document.createElement('div'), { className: 'draw-friend-chips', role: 'group' });
    if (!ranked) {
      chips.append(chipFor(own));
      for (const row of rows) chips.append(chipFor(row));
    } else {
      const everyone = rankedRoundChips(rows, own);
      const layout = chipStripLayout(everyone);
      for (const row of layout.inline) chips.append(chipFor(row));
      if (layout.more.length) {
        const hidden = layout.more.find((row) => isOn(row) || loadingId === row.friendId);
        const more = Object.assign(document.createElement('button'), {
          type: 'button',
          className: `draw-friend-chip draw-friend-more${hidden ? ' has-ink is-selected' : ''}`,
          textContent: `+${layout.more.length} more`,
        });
        if (hidden && inkOf(hidden)) more.setAttribute('style', `--ink:${inkOf(hidden)}`);
        more.addEventListener('click', () => openSheet(everyone));
        chips.append(more);
      }
    }
    if (ranked) strip.append(chips); else strip.append(title, chips);
  };

  render();
  host.append(strip);
  loadAll();
  // A standings numeral tap enters the globe with that player selected; it
  // runs the same pick a chip tap does, so the score card, highlight and
  // camera all follow one path.
  const pickFriend = (friendId) => {
    const row = rows.find((item) => item.friendId === friendId);
    return row ? pick(row) : null;
  };
  return { element: strip, selection, pickFriend, destroy: () => { destroyed = true; closeSheet(); strip.remove(); } };
}

// The standings card (Option 1 from the mockup): one row per ranked player,
// the winner's row gilded, each carrying its five round numerals in round
// order. Rows are not buttons (Sean, 2026-12-14): only the numerals navigate,
// through `onPick({ slot, friendId })` (friendId null for You), and the gold
// button outside this list opens the sketches. A round the player did not
// play (no comparable round) is a disabled dash, never a tappable zero.
export function mountDrawStandings({ host, rows = [], onPick = () => {}, ownInk = null }) {
  host.replaceChildren(...rows.map((row) => {
    const item = Object.assign(document.createElement('li'), { className: `draw-standings-row${row.rank === 1 ? ' is-winner' : ''}` });
    const top = Object.assign(document.createElement('div'), { className: 'draw-standings-top' });
    const name = Object.assign(document.createElement('span'), { className: 'draw-standings-name', textContent: row.name });
    if (row.rank === 1) name.append(Object.assign(document.createElement('small'), { textContent: 'Winner' }));
    // The seal disc is the player's colour, as on the chips: their own disc
    // for a friend, the player's own ink for You.
    const ink = row.you ? ownInk : friendDrawInkColor(row);
    // Up to two initials, as the mockup's seals show (SG for You).
    const seal = Object.assign(document.createElement('span'), { className: 'draw-friend-seal draw-standings-seal', textContent: (row.seal?.initials || row.name || '?').trim().slice(0, 2).toUpperCase() || '?' });
    if (ink) seal.setAttribute('style', `--ink:${ink};--seal-text:${contrastTextColor(ink)}`);
    top.append(
      Object.assign(document.createElement('span'), { className: 'draw-standings-rank', textContent: String(row.rank) }),
      seal,
      name,
      Object.assign(document.createElement('span'), { className: 'draw-standings-total', textContent: number(row.total).toLocaleString() }),
    );
    const rounds = Object.assign(document.createElement('div'), { className: 'draw-standings-rounds' });
    (row.rounds || []).forEach((score, slot) => {
      const known = score !== null;
      const cell = Object.assign(document.createElement('button'), {
        type: 'button',
        className: `draw-standings-round${row.best?.[slot] ? ' is-best' : ''}`,
        textContent: known ? number(score).toLocaleString() : '–',
        disabled: !known,
      });
      cell.setAttribute('aria-label', known ? `Round ${slot + 1}, ${number(score).toLocaleString()}, open sketches` : `Round ${slot + 1}, not played`);
      cell.addEventListener('click', () => { if (known) onPick({ slot, friendId: row.you ? null : row.friendId }); });
      rounds.append(cell);
    });
    item.append(top, rounds);
    return item;
  }));
  return { element: host };
}

// Summary chips reuse the same selection semantics. Lane 3 supplies a
// complete friend session on demand and paints its five listed rounds.
export function mountDrawFriendSummary({ host, ownSession, friends = [], loadFriendSession, renderSession }) {
  const selection = createDrawFriendSelection();
  const strip = document.createElement('section');
  strip.className = 'draw-friends draw-friends-summary';
  const summary = drawFriendSummaryState(friends);
  const sorted = summary.rows;
  let loadingId = null;
  const own = { you: true, score: number(ownSession?.total), displayName: 'You', seal: { initials: 'Y' } };
  const render = () => {
    strip.replaceChildren();
    if (summary.kind === 'empty') {
      strip.append(Object.assign(document.createElement('p'), { className: 'draw-friends-empty', textContent: 'No friends have played this round yet' }));
      return;
    }
    strip.append(Object.assign(document.createElement('p'), { className: 'draw-friends-title', textContent: 'Friends today · tap to compare' }));
    const chips = Object.assign(document.createElement('div'), { className: 'draw-friend-chips', role: 'group' });
    chips.append(button(own, !selection.selectedFriendId, () => { selection.select(null); renderSession?.(ownSession); render(); }));
    for (const friend of sorted) chips.append(button({ ...friend, score: friend.total }, selection.selectedFriendId === friend.friendId, async () => {
      if (friend.played === false) return;
      const selected = selection.select(friend.friendId);
      if (!selected) { renderSession?.(ownSession); render(); return; }
      loadingId = friend.friendId; render();
      try { renderSession?.(await loadFriendSession(friend)); } catch { selection.reset(); renderSession?.(ownSession); } finally { loadingId = null; render(); }
    }, loadingId === friend.friendId));
    strip.append(chips);
  };
  render(); host.append(strip);
  return { element: strip, selection, destroy: () => strip.remove() };
}
