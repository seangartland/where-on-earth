// One top-friends pin toggle for both surfaces that offer it: the "+N more"
// sheet on Sketch and the Passport Friends page. It reads and writes the one
// account-stored ordered list in friends.js (never a list of its own), so the
// two placements can never drift apart.
import { cachedTopFriendIds, saveTopFriends } from './friends.js';
import { isSignedIn } from './session.js';

export const TOP_FRIENDS_LIMIT = 5;

const PIN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 4 4v2h-5v6l-1 1-1-1v-6H6v-2l4-4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

// Returns null when there is no account: signed-out players have no pins and
// see no toggle. `onChange` receives the saved ordered list after a write so
// the surface can repaint its window under the new fill rule.
export function createFriendPinToggle(friendId, { onChange = () => {} } = {}) {
  if (!isSignedIn()) return null;
  const control = document.createElement('span');
  control.className = 'friend-pin-control';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'friend-pin-toggle';
  const icon = document.createElement('span');
  icon.innerHTML = PIN_ICON;
  const label = document.createElement('span');
  label.className = 'friend-pin-label';
  const spinner = document.createElement('span');
  spinner.className = 'friend-pin-spinner';
  spinner.setAttribute('aria-hidden', 'true');
  button.append(icon, label, spinner);
  const note = document.createElement('span');
  note.className = 'friend-pin-note';
  note.textContent = 'Up to 5 top friends. Unpin one first.';
  note.hidden = true;
  let busy = false;

  const setState = (name, enabled) => {
    const states = button.className.split(' ').filter((value) => value && value !== name);
    if (enabled) states.push(name);
    button.className = states.join(' ');
  };

  // The limit is a stated, disabled state now, not a note after the refusal.
  const sync = () => {
    const ids = cachedTopFriendIds();
    const pinned = ids.includes(friendId);
    const full = !pinned && ids.length >= TOP_FRIENDS_LIMIT;
    note.hidden = true;
    setState('is-pinned', pinned);
    button.setAttribute('aria-pressed', String(pinned));
    label.textContent = pinned ? 'Pinned' : 'Pin';
    button.disabled = busy || full;
    if (full) {
      button.setAttribute('aria-label', 'Top friends is full. Unpin one to swap.');
      button.title = 'Top friends is full. Unpin one to swap.';
    } else {
      button.setAttribute('aria-label', pinned ? 'Unpin from top friends' : 'Pin to top friends');
      button.title = '';
    }
  };

  button.addEventListener('click', async () => {
    if (busy) return;
    const current = cachedTopFriendIds();
    const pinned = current.includes(friendId);
    if (!pinned && current.length >= TOP_FRIENDS_LIMIT) {
      note.hidden = false;
      return;
    }
    busy = true;
    setState('is-saving', true);
    sync();
    try {
      const saved = await saveTopFriends(pinned
        ? current.filter((id) => id !== friendId)
        : [...current, friendId]);
      onChange(saved);
      if (typeof control.dispatchEvent === 'function') {
        control.dispatchEvent(new CustomEvent('friend-pin-change', { bubbles: true, detail: { friendId, topFriendIds: saved } }));
      }
    } catch {
      button.setAttribute('aria-label', 'Could not save. Try again.');
      button.title = 'Could not save your top friends.';
    } finally {
      busy = false;
      setState('is-saving', false);
      sync();
    }
  });

  sync();
  control.append(button, note);
  return control;
}
