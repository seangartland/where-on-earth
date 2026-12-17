// The Passport Friends page: the sole browse/manage friends list, Add friends,
// invites, the share-pins preference, and the pending-invite prompt. It reads
// and writes through the friends data layer (src/account/friends.js); it owns
// no identity of its own and opens the one shared friend-profile detail.
import { ACCOUNTS_ENABLED } from '../core/config.js';
import { isSignedIn } from '../account/session.js';
import { acceptInvite, createInvite, listFriends, previewInvite, updateProfile } from '../account/friends.js';
import { friendRowHtml, mountFriendRow } from '../account/identity.js';
import { knownCount, loadingErrorHtml, loadingSkeletonHtml } from '../core/loading-skeleton.mjs';
import { escapeHtml } from '../core/html.js';
import { openFriendProfile } from './friend-profile.js';

let state = null;
let loaded = false;
let pendingToken = '';
let current = { box: null, edge: null };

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

function invitePromptHtml(inviterName, me) {
  return `<section class="account-invite-prompt"><p class="eyebrow">Friend invite</p><h3 id="pp-invite-title">Add ${escapeHtml(inviterName)} as a friend?</h3><p class="account-copy">You'll see each other's pins after you both play a Daily location.</p>${me.displayName ? '' : '<form class="account-invite-name"><label for="pp-invite-display-name">Your name for friends</label><input id="pp-invite-display-name" name="displayName" maxlength="20" placeholder="Add your name" required><button class="primary" type="submit">Save and add</button></form>'}<div class="account-invite-actions"><button class="primary account-accept" type="button">Add</button><button class="text-button account-not-now" type="button">Not now</button></div><p class="account-status" aria-live="polite"></p></section>`;
}

function invalidInviteHtml() {
  return '<section class="account-invite-prompt"><p class="eyebrow">Friend invite</p><h3>This invite link is no longer valid.</h3><button class="primary account-invite-done" type="button">Done</button></section>';
}

export function addFriendModalHtml(me) {
  const nameForm = me.displayName ? '' : `<form class="account-name-form"><label for="account-friend-name">Your name for friends</label><div class="account-inline-edit"><input id="account-friend-name" name="displayName" maxlength="20" value="${escapeHtml(me.displayName || '')}" placeholder="Add your name" required><button class="text-button" type="submit">Save</button></div></form>`;
  return `<div class="account-modal account-add-friend-modal" hidden><div class="account-modal-panel glass" role="dialog" aria-modal="true" aria-labelledby="add-friends-title"><button class="icon-close account-modal-close" aria-label="Close Add friends">×</button><h3 id="add-friends-title">Add friends</h3>${nameForm}<button class="primary account-invite" type="button">Invite a friend</button><div class="account-invite-link" hidden><input class="account-invite-link-input" type="text" readonly aria-label="Friend invite link"><div class="account-invite-link-actions"><button class="account-invite-copy" type="button">Copy</button><button class="account-invite-share" type="button" hidden>Share</button></div></div><p class="account-small-print">Links work once and expire in 7 days.</p><p class="account-small-print">Earn 25 XP when a friend joins and finishes their first Daily, up to 5 friends.</p><p class="account-status" aria-live="polite"></p></div></div>`;
}

function inviteMessage(url) {
  return `Add me as a friend on Where on Earth and compare Daily pins: ${url}`;
}

function markInviteCopied() {
  current.box?.querySelectorAll('.account-invite-copy, .account-invite-share').forEach((button) => button.classList.remove('cta-glow'));
  status('Link copied');
  const copyButton = current.box?.querySelector('.account-invite-copy');
  if (!copyButton || copyButton.dataset.copied) return;
  copyButton.dataset.copied = '1';
  const label = copyButton.textContent;
  copyButton.textContent = 'Copied';
  setTimeout(() => { copyButton.textContent = label; delete copyButton.dataset.copied; }, 2500);
}

function showInviteLink(url) {
  const wrap = current.box?.querySelector('.account-invite-link');
  const input = current.box?.querySelector('.account-invite-link-input');
  const shareButton = current.box?.querySelector('.account-invite-share');
  if (!wrap || !input) return;
  input.value = url;
  wrap.hidden = false;
  if (shareButton) shareButton.hidden = !navigator.share;
  status('Invite link ready. Tap Copy, or long-press the link to copy it.');
  current.box.querySelectorAll('.account-invite-copy, .account-invite-share')
    .forEach((button) => { if (!button.hidden) button.classList.add('cta-glow'); });
  input.select();
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(inviteMessage(url)).then(
      () => markInviteCopied(),
      () => { /* refused: the illuminated buttons carry it from here */ },
    );
  }
}

async function copyInviteLinkNow(input) {
  const text = inviteMessage(input.value);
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
  status('Could not copy automatically. Long-press the link above to copy it.', true);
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
    input.value = result.me.displayName;
    status('Name saved');
    return true;
  } catch (error) {
    status(error.code === 'INVALID_NAME' ? 'Use a name from 1 to 20 characters.' : (error.message || 'Could not save your name'), true);
    input?.focus();
    return false;
  }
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
    await acceptInvite(pendingToken);
    clearPendingToken();
    await reload();
  } catch (error) {
    loading(button, false);
    if (error.code === 'INVITE_INVALID') {
      const prompt = current.box.querySelector('.account-invite-prompt');
      if (prompt) prompt.outerHTML = invalidInviteHtml();
      bindInvite();
    } else if (error.code === 'FRIEND_LIMIT') status('You or this friend already has 50 friends.', true);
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
      await acceptInvite(pendingToken);
      clearPendingToken();
      await reload();
    } catch (error) {
      loading(button, false);
      if (error.code === 'INVALID_NAME') status('Use a name from 1 to 20 characters.', true);
      else if (error.code === 'INVITE_INVALID') status('This invite link is no longer valid.', true);
      else if (error.code === 'FRIEND_LIMIT') status('You or this friend already has 50 friends.', true);
      else if (error.code === 'SELF_INVITE') status("You can't accept your own invite.", true);
      else status(error.message || 'Could not add this friend', true);
    }
  });
}

function bindAddFriends() {
  const box = current.box;
  if (!box) return;
  const modal = box.querySelector('.account-add-friend-modal');
  const open = () => { if (modal) { modal.hidden = false; box.querySelector('#account-friend-name')?.focus(); } };
  const close = () => { if (modal) modal.hidden = true; };
  box.querySelector('.account-add-friend')?.addEventListener('click', open);
  box.querySelector('.account-modal-close')?.addEventListener('click', close);
  modal?.addEventListener('click', (event) => { if (event.target === modal) close(); });
  box.querySelector('.account-name-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    await saveName();
  });
  box.querySelector('.account-invite')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (!state?.me?.displayName && !await saveName()) return;
    loading(button, true, 'Making link...');
    try {
      const invite = await createInvite();
      const url = `${location.origin}/friend-invite/${encodeURIComponent(invite.token)}`;
      loading(button, false);
      showInviteLink(url);
    } catch (error) {
      loading(button, false);
      if (error.code === 'NAME_REQUIRED') {
        status('Add your name first.', true);
        current.box.querySelector('#account-friend-name')?.focus();
      } else if (error.code === 'INVITE_LIMIT') status('You already have too many open invite links.', true);
      else status(error.message || 'Could not create an invite', true);
    }
  });
  box.querySelector('.account-invite-copy')?.addEventListener('click', (event) => {
    event.preventDefault();
    const input = box.querySelector('.account-invite-link-input');
    if (input?.value) copyInviteLinkNow(input);
  });
  box.querySelector('.account-invite-share')?.addEventListener('click', async (event) => {
    event.preventDefault();
    const input = box.querySelector('.account-invite-link-input');
    if (!input?.value) return;
    try {
      // No separate url field: iOS Messages drops the text when both are
      // present and sends the bare link. The message text carries the URL.
      await navigator.share({ title: 'Where on Earth?', text: inviteMessage(input.value) });
      box.querySelectorAll('.account-invite-copy, .account-invite-share').forEach((button) => button.classList.remove('cta-glow'));
    } catch (error) {
      if (error.name !== 'AbortError') status('Could not share automatically. Long-press the link above to copy it.', true);
    }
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
      invite = invitePromptHtml(preview?.inviterName || 'this traveler', me);
    } catch (error) {
      invite = error.code === 'INVITE_INVALID' ? invalidInviteHtml() : invitePromptHtml('a friend', me);
    }
  }
  box.innerHTML = `${invite}<section class="traveler-friends pp-friends"><div class="traveler-section-head"><h3>Friends</h3><span>${friends.length}</span></div><ul class="friends-page-list">${friends.length ? friends.map(friendRowHtml).join('') : '<li class="account-friends-empty">No friends yet. Invite someone to compare Daily pins.</li>'}</ul><label class="account-share-row"><span><strong>Share my Daily pins with friends</strong><small>Turning this off also stops you seeing friends\' pins.</small></span><input class="account-share-input" type="checkbox" ${me.sharePins !== false ? 'checked' : ''}><span class="account-toggle" aria-hidden="true"></span></label><button class="primary account-add-friend" type="button">Add friend</button>${addFriendModalHtml(me)}</section>`;
  box.querySelectorAll('.friend-page-item').forEach((item) => {
    const friend = friends.find((entry) => entry.friendId === item.dataset.friendId);
    if (friend) mountFriendRow(item, friend, { onOpen: openFriendProfile });
  });
  bindInvite();
  bindAddFriends();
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
