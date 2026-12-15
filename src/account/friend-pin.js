// One top-friends pin toggle for both surfaces that offer it: the "+N more"
// sheet on Sketch and the Passport Friends page. It reads and writes the one
// account-stored ordered list in friends.js (never a list of its own), so the
// two placements can never drift apart.
import { cachedTopFriendIds, saveTopFriends } from './friends.js';
import { isSignedIn } from './session.js';

export const TOP_FRIENDS_LIMIT = 5;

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
  const note = document.createElement('small');
  note.className = 'friend-pin-note';
  note.hidden = true;
  let busy = false;

  const sync = () => {
    const pinned = cachedTopFriendIds().includes(friendId);
    button.className = `friend-pin-toggle${pinned ? ' is-pinned' : ''}`;
    button.textContent = pinned ? 'Pinned' : 'Pin';
    button.setAttribute('aria-pressed', String(pinned));
    button.setAttribute('aria-label', pinned ? 'Unpin from top friends' : 'Pin to top friends');
  };
  const showNote = (message) => {
    note.textContent = message;
    note.hidden = false;
    clearTimeout(note.timer);
    note.timer = setTimeout(() => { note.hidden = true; }, 4000);
  };

  button.addEventListener('click', async () => {
    if (busy) return;
    const current = cachedTopFriendIds();
    const pinned = current.includes(friendId);
    if (!pinned && current.length >= TOP_FRIENDS_LIMIT) {
      showNote(`Up to ${TOP_FRIENDS_LIMIT} top friends. Unpin one first.`);
      return;
    }
    busy = true;
    button.disabled = true;
    try {
      const saved = await saveTopFriends(pinned
        ? current.filter((id) => id !== friendId)
        : [...current, friendId]);
      sync();
      onChange(saved);
    } catch {
      showNote('Could not save your top friends.');
    } finally {
      busy = false;
      button.disabled = false;
    }
  });

  sync();
  control.append(button, note);
  return control;
}
