// Daily Sketch result friends are deliberately independent of the result
// screen. Lane 3 supplies the completed-friend summary and callbacks that
// paint the globe and score card; this module owns only the chip interaction.
import { accountApi } from '../account/api.js';
import { isSignedIn, readAccountSession } from '../account/session.js';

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
// drawing is fetched.
export function drawFriendRows(friends = [], slot, targetId = null) {
  return friends
    .map((friend, index) => {
      const round = targetId
        ? friend?.rounds?.find((item) => item.targetId === targetId)
          || friend?.rounds?.find((item) => !item.targetId && Number(item.slot) === Number(slot))
          || null
        : roundFor(friend, slot);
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

function button(row, selected, onClick, loading = false) {
  const chip = Object.assign(document.createElement('button'), {
    type: 'button', className: `draw-friend-chip${selected ? ' is-selected' : ''}${loading ? ' is-loading' : ''}`,
  });
  chip.setAttribute('aria-pressed', String(selected));
  chip.disabled = loading;
  chip.append(
    Object.assign(document.createElement('span'), { className: 'draw-friend-seal', textContent: initial(row) }),
    Object.assign(document.createElement('span'), { className: 'draw-friend-name', textContent: row.you ? 'You' : (row.displayName || row.name || 'Friend') }),
    Object.assign(document.createElement('b'), { textContent: loading ? 'Loading…' : row.played === false ? 'Not played' : number(row.score).toLocaleString() }),
  );
  chip.addEventListener('click', onClick);
  return chip;
}

// Mount underneath Lane 3's globe/card. `ownRound` is the local round record;
// `friends` is its completed-friend summary. No request happens at mount.
export function mountDrawFriendChips({ host, date, slot, targetId = null, ownRound, friends = [], renderDrawing, renderScores, onInvite, fetchRound = fetchDrawFriendRound }) {
  const selection = createDrawFriendSelection();
  const strip = document.createElement('section');
  strip.className = 'draw-friends';
  strip.setAttribute('aria-label', 'Friends this round');
  let rows = drawFriendRows(friends, slot, targetId);
  const own = { you: true, score: number(ownRound?.total), displayName: 'You', seal: { initials: 'Y' } };
  let loadingId = null;

  const showOwn = () => {
    renderDrawing?.(ownRound?.points || [], ownRound);
    renderScores?.(ownRound);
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
    chips.append(button(own, !selection.selectedFriendId, () => { selection.select(null); showOwn(); render(); }));
    for (const row of rows) {
      chips.append(button(row, selection.selectedFriendId === row.friendId, async () => {
        const selected = selection.select(row.friendId);
        if (!selected) { showOwn(); render(); return; }
        loadingId = row.friendId;
        render();
        try {
          const response = await fetchRound(date, row.friendId, row.roundSlot ?? slot, targetId);
          if (selection.selectedFriendId !== row.friendId) return;
          if (!friendRoundMatchesTarget(response, targetId)) {
            // A different target at this slot: not comparable, so the
            // player's own drawing stays and the chip leaves the strip.
            rows = rows.filter((item) => item.friendId !== row.friendId);
            throw new Error('Friend round is a different target');
          }
          const round = response?.round || response;
          if (!round) throw new Error('Friend round unavailable');
          renderDrawing?.(round?.points || [], round);
          renderScores?.(round);
        } catch {
          selection.reset();
          showOwn();
        } finally {
          loadingId = null;
          render();
        }
      }, loadingId === row.friendId));
    }
    strip.append(title, chips);
  };

  render();
  host.append(strip);
  return { element: strip, selection, destroy: () => strip.remove() };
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
