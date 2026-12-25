// The Passport Friends page: the sole browse/manage friends list, Add friends,
// invites, the share-pins preference, and the pending-invite prompt. It reads
// and writes through the friends data layer (src/account/friends.js); it owns
// no identity of its own and opens the one shared friend-profile detail.
import { ACCOUNTS_ENABLED } from '../core/config.js';
import { isSignedIn, readAccountSession } from '../account/session.js';
import { acceptInvite, cachedTopFriendIds, getPersonalInvite, listFriends, previewInvite, resetPersonalInvite, updateProfile } from '../account/friends.js';
import { TOP_FRIENDS_LIMIT } from '../account/friend-pin.js';
import { friendRowHtml, mountFriendRow } from '../account/identity.js';
import { knownCount, loadingErrorHtml, loadingSkeletonHtml } from '../core/loading-skeleton.mjs';
import { escapeHtml } from '../core/html.js';
import { openFriendProfile } from './friend-profile.js';
import { handleAssignedLine, invitePromptTitle } from '../account/handle.js';

let state = null;
let loaded = false;
let pendingToken = '';
let current = { box: null, edge: null };
// The worker owns the stable personal link; this tiny cache only avoids a
// redundant request during one open sheet.
let openInvite = null;

function readPendingToken() {
  const value = window.getPendingFriendToken?.()
    || window.getPendingFriendInvite?.()
    || window.__woePendingFriendToken
    || window.__WOE_PENDING_FRIEND_TOKEN__;
  return value ? String(value) : '';
}

function clearPendingToken() {
  pendingToken = '';
  window.clearPendingFriendToken?.();
  window.clearPendingFriendInvite?.();
}

function loading(button, active, label) {
  if (!button) return;
  button.disabled = active;
  if (active) {
    button.dataset.label = button.textContent;
    button.textContent = label;
  } else button.textContent = button.dataset.label || button.textContent;
}

function status(message, error = false) {
  const box = current.box;
  if (!box) return;
  const line = box.querySelector('.account-add-friend-modal:not([hidden]) .account-status')
    || box.querySelector('.account-invite-prompt .account-status')
    || box.querySelector('.account-status');
  if (!line) return;
  line.textContent = message;
  line.classList.toggle('is-error', error);
}

// The one route for a friends intent from anywhere in the client: signed in it
// lands on Passport Friends; signed out the account sheet runs sign-in first
// and returns here (see openAccountSheet's friends intent).
export async function openFriendsHome() {
  if (!isSignedIn()) {
    const { openAccountSheet } = await import('../account/sheet.js');
    await openAccountSheet(null, { intent: 'friends' });
    return;
  }
  window.dispatchEvent(new CustomEvent('woe-open-passport-friends'));
}

function invitePromptHtml(inviterName, me, inviterHandle) {
  return `<section class="account-invite-prompt"><p class="eyebrow">Friend invite</p><h3 id="pp-invite-title">${escapeHtml(invitePromptTitle(inviterName, inviterHandle))}</h3><p class="account-copy">You'll see each other's pins after you both play a Daily location.</p>${me.displayName ? '' : '<form class="account-invite-name"><label for="pp-invite-display-name">Your name for friends</label><input id="pp-invite-display-name" name="displayName" maxlength="20" placeholder="Add your name" required><p class="account-small-print">You can change it later in Customize.</p><button class="primary" type="submit">Save and add</button></form>'}<div class="account-invite-actions"><button class="primary account-accept" type="button">Add</button><button class="text-button account-not-now" type="button">Not now</button></div><p class="account-status" aria-live="polite"></p></section>`;
}

function invalidInviteHtml() {
  return '<section class="account-invite-prompt"><p class="eyebrow">Friend invite</p><h3>This invite link is no longer valid.</h3><button class="primary account-invite-done" type="button">Done</button></section>';
}

export function addFriendModalHtml(me) {
  const named = Boolean(me.displayName);
  const nameForm = named ? '' : `<form class="account-name-form"><label for="account-friend-name">Your name for friends</label><input id="account-friend-name" name="displayName" maxlength="20" placeholder="Add your name" required><p class="account-small-print">Your friends see this name. You can change it later in Customize.</p></form>`;
  return `<div class="account-modal account-add-friend-modal" hidden><div class="account-modal-panel account-invite-sheet" role="dialog" aria-modal="true" aria-labelledby="add-friends-title"><button class="icon-close account-modal-close" aria-label="Close invite">×</button><h3 id="add-friends-title">Invite a friend</h3>${nameForm}${named ? `<p class="account-invite-as">Friends will see you as <strong>${escapeHtml(me.displayName)}</strong>.</p>` : ''}<button class="primary account-invite" type="button">${named ? 'Share invite link' : 'Save and share invite'}</button><div class="account-invite-link" hidden><input class="account-invite-link-input" type="text" readonly aria-label="Friend invite link"><button class="account-invite-copy" type="button">Copy</button></div><button class="text-button account-invite-reset" type="button" hidden>Reset link</button><p class="account-small-print">Earn 25 XP when a friend joins and finishes their first Daily, up to 5 friends.</p><p class="account-status" aria-live="polite"></p></div></div>`;
}

// The invite link is reused while it is the same account's and the worker's
// 7-day expiry has not passed; otherwise the sheet mints a new one.
export function reusableInviteLink(cached, accountKey, now = Date.now()) {
  if (!cached || cached.accountKey !== accountKey) return null;
  return cached;
}

// The pinned group is pure list math: pin order first (You's window rule is
// unchanged elsewhere), the rest in server order. Pin UI exists only above
// the 5-friend window, and stops at exactly 5 pins.
export function friendsPageModel(friends = [], topFriendIds = []) {
  const byId = new Map(friends.map((friend) => [friend.friendId, friend]));
  const top = [];
  const seen = new Set();
  for (const id of topFriendIds) {
    const friend = byId.get(id);
    if (!friend || seen.has(id)) continue;
    seen.add(id);
    top.push(friend);
    if (top.length >= TOP_FRIENDS_LIMIT) break;
  }
  return {
    pinUi: friends.length > TOP_FRIENDS_LIMIT,
    top,
    others: friends.filter((friend) => !seen.has(friend.friendId)),
    limit: TOP_FRIENDS_LIMIT,
    atLimit: top.length >= TOP_FRIENDS_LIMIT,
  };
}

function groupHtml(label, countLabel, friends, pinUi) {
  return `<div class="friends-group-head"><h3>${label}</h3><span>${countLabel}</span></div><ul class="friends-page-list"${pinUi ? ' data-pin-ui="on"' : ''}>${friends.map(friendRowHtml).join('')}</ul>`;
}

function emptyHtml() {
  return `<div class="friends-empty-state"><span class="friends-empty-seal" aria-hidden="true"></span><div><strong>Your first travel companion</strong><p>No friends yet. Invite someone to compare Daily pins.</p></div></div><button class="primary friends-empty-cta account-add-friend" type="button">Invite a friend</button>`;
}

function shareRowHtml(me) {
  return `<label class="friends-quiet-row"><span>Share my Daily pins</span><input class="account-share-input" type="checkbox" ${me.sharePins !== false ? 'checked' : ''}><span class="account-toggle" aria-hidden="true"></span></label>`;
}

function inviteBarHtml() {
  return '<div class="friends-invite-bar"><button class="primary account-add-friend" type="button">Invite a friend</button></div>';
}

function listHtml(friends, topFriendIds) {
  if (!friends.length) return emptyHtml();
  const model = friendsPageModel(friends, topFriendIds);
  if (!model.pinUi) {
    return `<div class="traveler-section-head"><h3>Friends</h3><span>${friends.length}</span></div><ul class="friends-page-list">${friends.map(friendRowHtml).join('')}</ul>`;
  }
  const topCount = model.atLimit ? `${model.top.length} of ${model.limit}, unpin one to swap` : `${model.top.length} of ${model.limit}`;
  return `${groupHtml('Top friends', topCount, model.top, true)}${groupHtml('Other friends', String(model.others.length), model.others, true)}`;
}

// The whole Friends body under the pending-invite prompt. Exported so the
// page's three layouts (empty, plain list, grouped list) are testable as text.
export function friendsBodyHtml({ friends = [], me = {}, topFriendIds = [] } = {}) {
  return `<section class="traveler-friends pp-friends"><div class="friends-list-zone">${listHtml(friends, topFriendIds)}</div>${friends.length ? shareRowHtml(me) : ''}${friends.length ? inviteBarHtml() : ''}${addFriendModalHtml(me)}</section>`;
}

function inviteMessage(url) {
  return `Add me as a friend on Where on Earth and compare Daily pins: ${url}`;
}

function markInviteCopied() {
  status('Link copied');
  const copyButton = current.box?.querySelector('.account-invite-copy');
  if (!copyButton || copyButton.dataset.copied) return;
  copyButton.dataset.copied = '1';
  copyButton.textContent = 'Copied';
  setTimeout(() => { copyButton.textContent = 'Copy'; delete copyButton.dataset.copied; }, 2500);
}

async function copyInviteLinkNow(input) {
  const text = input.value;
  try {
    await navigator.clipboard.writeText(text);
    markInviteCopied();
    return;
  } catch {
    // Safari rejects clipboard writes outside a live tap gesture; fall back below.
  }
  try {
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.setAttribute('readonly', '');
    temp.style.position = 'absolute';
    temp.style.left = '-9999px';
    document.body.appendChild(temp);
    temp.select();
    temp.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(temp);
    if (copied) { markInviteCopied(); return; }
  } catch {
    // Fall through to the manual-copy hint; the link stays visible either way.
  }
  status('Could not copy automatically. Long-press the link to copy it.', true);
}

async function shareInvite(url) {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Where on Earth?', text: inviteMessage(url) });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  const input = current.box?.querySelector('.account-invite-link-input');
  if (input?.value) await copyInviteLinkNow(input);
}

// Gets the account's reusable link on sheet open. The server owns its stable
// lifetime, so this never creates a one-use invite.
async function ensureInviteLink() {
  const box = current.box;
  const input = box?.querySelector('.account-invite-link-input');
  const wrap = box?.querySelector('.account-invite-link');
  if (!input || !wrap) return null;
  const session = readAccountSession();
  const accountKey = session?.accountId || session?.sessionToken || '';
  let cached = reusableInviteLink(openInvite, accountKey);
  if (!cached) {
    status('Making your invite link...');
    const invite = await getPersonalInvite();
    if (!invite?.token) {
      status('Could not create an invite. Try again.', true);
      return null;
    }
    cached = {
      accountKey,
      url: `${location.origin}/friend-invite/${encodeURIComponent(invite.token)}`,
      createdAt: Date.now(),
    };
    openInvite = cached;
  }
  input.value = cached.url;
  wrap.hidden = false;
  const reset = box?.querySelector('.account-invite-reset');
  if (reset) reset.hidden = false;
  status('Invite link ready.');
  return cached;
}

async function saveName() {
  const input = current.box?.querySelector('#account-friend-name');
  const displayName = input?.value.trim() || '';
  if (!displayName) {
    status('Add your name first.', true);
    input?.focus();
    return false;
  }
  try {
    const result = await updateProfile({ displayName });
    state.me = result.me;
    status('Name saved');
    return true;
  } catch (error) {
    status(error.code === 'INVALID_NAME' ? 'Use a name from 1 to 20 characters.' : (error.message || 'Could not save your name'), true);
    input?.focus();
    return false;
  }
}

// After a first-run save the sheet becomes the named one: the form goes, the
// "Friends will see you as" line arrives, and the primary becomes Share.
function paintInviteSheet() {
  const box = current.box;
  const named = Boolean(state?.me?.displayName);
  box?.querySelector('.account-name-form')?.remove();
  let as = box?.querySelector('.account-invite-as');
  if (named && box && !as) {
    as = document.createElement('p');
    as.className = 'account-invite-as';
    box.querySelector('#add-friends-title')?.after(as);
  }
  if (as && named) {
    as.innerHTML = `Friends will see you as <strong>${escapeHtml(state.me.displayName)}</strong>.`;
    as.hidden = false;
  }
  const primary = box?.querySelector('.account-invite');
  if (primary) primary.textContent = named ? 'Share invite link' : 'Save and share invite';
}

// The success line after an accept that gave the player a handle. Held until
// the next render shows it once; an old worker sends no handle, so no line.
let acceptedNote = '';
function rememberAccepted(response) {
  acceptedNote = response?.handleAssigned ? handleAssignedLine(response.handle) : '';
}

async function reload() {
  state = await listFriends();
  if (!state || !Array.isArray(state.friends)) throw new Error('no friends data');
  await renderLoaded();
}

async function acceptPending(button) {
  if (!state?.me?.displayName) {
    current.box?.querySelector('#pp-invite-display-name')?.focus();
    return;
  }
  loading(button, true, 'Adding...');
  try {
    rememberAccepted(await acceptInvite(pendingToken));
    clearPendingToken();
    await reload();
  } catch (error) {
    loading(button, false);
    if (error.code === 'INVITE_INVALID') {
      const prompt = current.box.querySelector('.account-invite-prompt');
      if (prompt) prompt.outerHTML = invalidInviteHtml();
      bindInvite();
    } else if (error.code === 'FRIEND_LIMIT') status('You or this friend already has 50 friends.', true);
    else if (error.code === 'ALREADY_FRIENDS') status('You are already friends.', true);
    else if (error.code === 'SELF_INVITE') status("You can't accept your own invite.", true);
    else if (error.code === 'NAME_REQUIRED') status('Add your name first.', true);
    else status(error.message || 'Could not add this friend', true);
  }
}

function bindInvite() {
  const box = current.box;
  if (!box) return;
  box.querySelector('.account-accept')?.addEventListener('click', (event) => acceptPending(event.currentTarget));
  box.querySelector('.account-not-now')?.addEventListener('click', () => {
    clearPendingToken();
    box.querySelector('.account-invite-prompt')?.remove();
  });
  box.querySelector('.account-invite-done')?.addEventListener('click', () => {
    clearPendingToken();
    box.querySelector('.account-invite-prompt')?.remove();
  });
  box.querySelector('.account-invite-name')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    const displayName = String(new FormData(form).get('displayName')).trim();
    loading(button, true, 'Saving...');
    try {
      const result = await updateProfile({ displayName });
      state.me = result.me;
      // The worker assigns the handle when the name is saved, so that result carries it.
      const accept = await acceptInvite(pendingToken);
      rememberAccepted({ handle: accept?.handle || result.me?.handle, handleAssigned: result.handleAssigned || accept?.handleAssigned });
      clearPendingToken();
      await reload();
    } catch (error) {
      loading(button, false);
      if (error.code === 'INVALID_NAME') status('Use a name from 1 to 20 characters.', true);
      else if (error.code === 'INVITE_INVALID') status('This invite link is no longer valid.', true);
      else if (error.code === 'FRIEND_LIMIT') status('You or this friend already has 50 friends.', true);
      else if (error.code === 'ALREADY_FRIENDS') status('You are already friends.', true);
      else if (error.code === 'SELF_INVITE') status("You can't accept your own invite.", true);
      else status(error.message || 'Could not add this friend', true);
    }
  });
}

function mountFriendRows() {
  const box = current.box;
  const friends = state?.friends || [];
  box?.querySelectorAll('.friend-page-item').forEach((item) => {
    const friend = friends.find((entry) => entry.friendId === item.dataset.friendId);
    if (friend) mountFriendRow(item, friend, { onOpen: openFriendProfile });
  });
}

function repaintList() {
  const zone = current.box?.querySelector('.friends-list-zone');
  if (!zone) return;
  zone.innerHTML = listHtml(state?.friends || [], cachedTopFriendIds());
  mountFriendRows();
}

function bindAddFriends() {
  const box = current.box;
  if (!box) return;
  const modal = box.querySelector('.account-add-friend-modal');
  const open = async () => {
    if (!modal) return;
    modal.hidden = false;
    if (state?.me?.displayName) {
      try { await ensureInviteLink(); } catch (error) {
        status(error.message || 'Could not load your invite link.', true);
      }
    } else box.querySelector('#account-friend-name')?.focus();
  };
  const close = () => { if (modal) modal.hidden = true; };
  box.querySelectorAll('.account-add-friend').forEach((button) => button.addEventListener('click', open));
  box.querySelector('.account-modal-close')?.addEventListener('click', close);
  modal?.addEventListener('click', (event) => { if (event.target === modal) close(); });
  box.querySelector('.account-name-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!await saveName()) return;
    paintInviteSheet();
    try { await ensureInviteLink(); } catch { /* the status line carries the error */ }
  });
  box.querySelector('.account-invite')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Making link...';
    try {
      if (!state?.me?.displayName) {
        if (!await saveName()) return;
        paintInviteSheet();
      }
      const link = await ensureInviteLink();
      if (link) await shareInvite(link.url);
    } catch (error) {
      status(error.message || 'Could not load your invite link', true);
    } finally {
      button.disabled = false;
      button.textContent = state?.me?.displayName ? 'Share invite link' : 'Save and share invite';
    }
  });
  box.querySelector('.account-invite-copy')?.addEventListener('click', (event) => {
    event.preventDefault();
    const input = box.querySelector('.account-invite-link-input');
    if (input?.value) copyInviteLinkNow(input);
  });
  box.querySelector('.account-invite-reset')?.addEventListener('click', async () => {
    if (!window.confirm('Reset this invite link? Your old link will stop working everywhere.')) return;
    try {
      const invite = await resetPersonalInvite();
      if (!invite?.token) throw new Error('Could not reset your invite link');
      const session = readAccountSession();
      openInvite = { accountKey: session?.accountId || session?.sessionToken || '', url: `${location.origin}/friend-invite/${encodeURIComponent(invite.token)}`, createdAt: Date.now() };
      const input = box.querySelector('.account-invite-link-input');
      if (input) input.value = openInvite.url;
      status('Invite link reset. Your old link no longer works.');
    } catch (error) { status(error.message || 'Could not reset your invite link.', true); }
  });
  box.querySelector('.account-share-input')?.addEventListener('change', async (event) => {
    const input = event.currentTarget;
    try {
      const result = await updateProfile({ sharePins: input.checked });
      state.me = result.me;
      status('Sharing preference saved');
    } catch (error) {
      input.checked = !input.checked;
      status(error.message || 'Could not save sharing preference', true);
    }
  });
}

async function renderLoaded() {
  const box = current.box;
  if (!box) return;
  const me = state.me || {};
  const friends = state.friends || [];
  let invite = '';
  if (pendingToken) {
    try {
      const preview = await previewInvite(pendingToken);
      invite = invitePromptHtml(preview?.inviterName || 'this traveler', me, preview?.inviterHandle);
    } catch (error) {
      invite = error.code === 'INVITE_INVALID' ? invalidInviteHtml() : invitePromptHtml('a friend', me);
    }
  }
  const note = acceptedNote ? `<p class="account-handle-note" role="status">${escapeHtml(acceptedNote)}</p>` : '';
  acceptedNote = '';
  box.innerHTML = `${invite}${note}${friendsBodyHtml({ friends, me, topFriendIds: cachedTopFriendIds() })}`;
  mountFriendRows();
  bindInvite();
  bindAddFriends();
  if (!box.dataset.friendPinBound) {
    box.dataset.friendPinBound = '1';
    box.addEventListener('friend-pin-change', repaintList);
  }
  if (current.edge) current.edge.textContent = knownCount(friends.length);
}

export async function renderFriendsPage(box, { edge = null } = {}) {
  current = { box, edge };
  if (!ACCOUNTS_ENABLED || !isSignedIn()) {
    loaded = false;
    state = null;
    box.innerHTML = '<p class="loading-error">Sign in to see this page of your passport.</p><button class="primary pp-friends-signin" type="button">Sign in</button>';
    box.querySelector('.pp-friends-signin')?.addEventListener('click', () => openFriendsHome());
    if (edge) edge.textContent = knownCount(null);
    return;
  }
  if (!loaded) box.innerHTML = loadingSkeletonHtml('friends');
  try {
    pendingToken = pendingToken || readPendingToken();
    const data = await listFriends();
    if (!data || !Array.isArray(data.friends)) throw new Error('no friends data');
    state = data;
    await renderLoaded();
    loaded = true;
  } catch {
    // A swallowed failure here is what left Sean's cover reading Friends 0
    // (2026-12-11): the edge stays a dash until a fetch actually lands.
    if (!loaded) { box.innerHTML = loadingErrorHtml('friends'); if (edge) edge.textContent = knownCount(null); }
  }
}

// A friend was removed (or the session changed): the Passport asks this page
// to refresh itself and the edge count without a skeleton flash.
export async function refreshFriendsPage() {
  if (!current.box || !isSignedIn()) return;
  try { await reload(); } catch { /* keep the last known list up */ }
}
