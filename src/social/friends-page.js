// The Passport Friends page: the sole browse/manage friends list, Add friends,
// invites, the share-pins preference, and the pending-invite prompt. It reads
// and writes through the friends data layer (src/account/friends.js); it owns
// no identity of its own and opens the one shared friend-profile detail.
import { ACCOUNTS_ENABLED } from '../core/config.js';
import { isSignedIn, readAccountSession } from '../account/session.js';
import { acceptFriendRequest, acceptInvite, cachedTopFriendIds, cancelFriendRequest, declineFriendRequest, getPersonalInvite, listFriends, lookupFriend, markRequestsSeen, previewInvite, resetPersonalInvite, sendFriendRequest, updateProfile } from '../account/friends.js';
import { TOP_FRIENDS_LIMIT } from '../account/friend-pin.js';
import { friendRowHtml, mountFriendRow } from '../account/identity.js';
import { renderAvatar } from '../account/avatar.js';
import { knownCount, loadingErrorHtml, loadingSkeletonHtml } from '../core/loading-skeleton.mjs';
import { escapeHtml } from '../core/html.js';
import { openFriendProfile } from './friend-profile.js';
import { localDateKey } from '../core/format.js';
import { loadFriendLineDays, paintFriendLines } from '../game/dateline-view.js';
import { handleAssignedLine, invitePromptTitle } from '../account/handle.js';
import {
  COPY, acceptedLine, acceptedNotes, cancelConfirm, canonicalTyped, cooldownUntil, declinedLine, formatProblem,
  friendLimitLine, hasRequestFields, rateLimitedLine, requestsRowHtml, requestsSectionHtml, resultRowHtml, resultView,
  searchHtml, sentSectionHtml, toggleHelp,
} from './friend-search.js';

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
    || box.querySelector('.fs-status')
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
  return `<section class="account-invite-prompt"><p class="eyebrow">Friend invite</p><h3 id="pp-invite-title">${escapeHtml(invitePromptTitle(inviterName, inviterHandle))}</h3><p class="account-copy">You'll see each other's pins after you both play a Daily location.</p>${me.displayName ? '' : '<form class="account-invite-name"><label for="pp-invite-display-name">Your name for friends</label><input id="pp-invite-display-name" name="displayName" maxlength="20" placeholder="Add your name" required><p class="account-small-print">You can change it later in Customize.</p><button class="primary" type="submit">Save and add</button></form>'}<div class="account-invite-actions">${me.displayName ? '<button class="primary account-accept" type="button">Add</button>' : ''}<button class="text-button account-not-now" type="button">Not now</button></div><p class="account-status" aria-live="polite"></p></section>`;
}

function invalidInviteHtml() {
  return '<section class="account-invite-prompt"><p class="eyebrow">Friend invite</p><h3>This invite link is no longer valid.</h3><button class="primary account-invite-done" type="button">Done</button></section>';
}

export function addFriendModalHtml(me) {
  const named = Boolean(me.displayName);
  const nameForm = named ? '' : `<form class="account-name-form"><label for="account-friend-name">Your name for friends</label><input id="account-friend-name" name="displayName" maxlength="20" placeholder="Add your name" required><p class="account-small-print">Your friends see this name. You can change it later in Customize.</p></form>`;
  return `<div class="account-modal account-add-friend-modal" hidden><div class="account-modal-panel account-invite-sheet" role="dialog" aria-modal="true" aria-labelledby="add-friends-title"><button class="icon-close account-modal-close" aria-label="Close invite">×</button><h3 id="add-friends-title">Invite a friend</h3>${nameForm}${named ? `<p class="account-invite-as">Friends will see you as <strong>${escapeHtml(me.displayName)}</strong>.</p>` : ''}<button class="primary account-invite" type="button">${named ? 'Share invite link' : 'Save and share invite'}</button><div class="account-invite-link" hidden><input class="account-invite-link-input" type="text" readonly aria-label="Friend invite link"><button class="account-invite-copy" type="button">Copy</button></div><button class="text-button account-invite-reset" type="button" hidden>Reset link</button><p class="account-small-print">Earn 25 XP when a friend joins through your link and finishes their first Daily, up to 5 friends.</p><p class="account-status" aria-live="polite"></p></div></div>`;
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
//
// `requests` is the worker's additive requests object. Without it (an old
// worker) the page is exactly what it was before search existed: no search
// field, no request or Sent sections, no request toggle.
export function friendsBodyHtml({ friends = [], me = {}, topFriendIds = [], requests, search = {}, now = Date.now() } = {}) {
  if (!hasRequestFields({ requests })) {
    return `<section class="traveler-friends pp-friends"><div class="friends-list-zone">${listHtml(friends, topFriendIds)}</div>${friends.length ? shareRowHtml(me) : ''}${friends.length ? inviteBarHtml() : ''}${addFriendModalHtml(me)}</section>`;
  }
  return `<section class="traveler-friends pp-friends">${requestsSectionHtml(requests.incoming || [], now)}${searchHtml({ hasFriends: friends.length > 0, searched: Boolean(search.searched), typed: search.typed || '' })}<div class="friends-list-zone">${listHtml(friends, topFriendIds)}</div>${sentSectionHtml(requests.outgoing || [], now)}${friends.length ? shareRowHtml(me) : ''}${requestsRowHtml(me)}${friends.length ? inviteBarHtml() : ''}${addFriendModalHtml(me)}</section>`;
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

// The search block's own state for this visit to the page. It survives the
// re-renders that follow a send, accept or cancel, so the result stays up.
const freshSearch = () => ({ typed: '', result: null, view: null, searched: false, sent: false, busy: false, line: '', error: false, afterName: '' });
let search = freshSearch();
// A line to show once after the next render (a re-render clears the status).
let afterRender = { message: '', error: false };
function statusAfterRender(message, error = false) { afterRender = { message, error }; }

function mountSeals(root) {
  root?.querySelectorAll('.fs-seal:not([data-mounted])').forEach((node) => {
    node.dataset.mounted = '1';
    node.append(renderAvatar({ v: 2, disc: node.dataset.disc, initials: node.dataset.initials }, 40, { compact: true, name: node.dataset.name }));
  });
}

function paintResult() {
  const box = current.box;
  const slot = box?.querySelector('.fs-result');
  if (!slot) return;
  slot.innerHTML = search.view ? resultRowHtml(search.view) : '';
  slot.classList.toggle('has-result', search.searched);
  mountSeals(slot);
  if (search.line) status(search.line, search.error);
}

function setSearchBusy(active) {
  search.busy = active;
  const button = current.box?.querySelector('.fs-find');
  if (!button) return;
  // Find keeps its width while a lookup runs; taps are ignored.
  button.disabled = active;
  button.classList.toggle('is-busy', active);
  button.setAttribute('aria-busy', active ? 'true' : 'false');
}

function showView(result, typed, options) {
  search.view = resultView(result, typed, options);
  search.line = search.view.line;
  search.error = false;
  paintResult();
}

async function runSearch() {
  if (search.busy) return;
  const box = current.box;
  const input = box?.querySelector('.fs-input');
  const typed = canonicalTyped(input?.value);
  search.typed = typed;
  search.searched = true;
  search.result = null; search.view = null; search.sent = false;
  const problem = formatProblem(typed);
  if (problem) {
    search.line = problem; search.error = true;
    paintResult();
    if (!typed) input?.focus();
    return;
  }
  if (!state?.me?.displayName) {
    // A request has to carry a name, so the existing name form comes first.
    search.afterName = typed;
    box.querySelector('.account-add-friend')?.click();
    return;
  }
  setSearchBusy(true);
  try {
    const data = await lookupFriend(typed);
    search.result = data?.result || null;
    showView(search.result, typed);
  } catch (error) {
    search.line = error.code === 'LOOKUP_LIMIT' ? rateLimitedLine(error.data?.retryAt) : COPY.failure;
    search.error = true;
    paintResult();
  } finally { setSearchBusy(false); }
}

function outgoingFor(handle) {
  return (state?.requests?.outgoing || []).find((entry) => entry.handle === handle) || null;
}

async function searchAction(id, button) {
  const result = search.result;
  if (!result || button.disabled) return;
  if (id === 'profile') { openFriendProfile(result.friendId, button); return; }
  if (id === 'add' || id === 'accept') {
    button.disabled = true;
    try {
      const response = await sendFriendRequest(result.target);
      if (response?.status === 'friends') {
        search.result = { ...result, relation: 'friend', friendId: response.friend?.friendId, target: undefined };
        search.view = resultView(search.result, search.typed);
        search.line = acceptedLine(result.displayName);
        statusAfterRender(search.line);
        await refreshFriendsPage();
        return;
      }
      search.sent = true;
      showView(result, search.typed, { sent: true });
      refreshFriendsPage();
    } catch (error) {
      button.disabled = false;
      search.error = true;
      if (error.code === 'TARGET_INVALID') search.line = COPY.expired;
      else if (error.code === 'ALREADY_FRIENDS') { showView({ ...result, relation: 'friend' }, search.typed); return; }
      else if (error.code === 'REQUEST_LIMIT') { showView({ ...result, relation: 'outgoing_cap' }, search.typed); return; }
      else if (error.code === 'FRIEND_LIMIT') search.line = id === 'accept' ? friendLimitLine(result.displayName) : COPY.friendCap;
      else if (error.code === 'REQUEST_COOLDOWN') { showView({ ...result, relation: 'cooldown', retryAt: error.data?.retryAt }, search.typed); return; }
      else search.line = error.message || COPY.failure;
      paintResult();
    }
    return;
  }
  if (id === 'cancel') {
    const entry = outgoingFor(result.handle);
    if (!entry) { search.line = COPY.gone; search.error = true; paintResult(); return; }
    await cancelRequest(entry, button);
  }
}

async function cancelRequest(entry, button) {
  if (!window.confirm(cancelConfirm(entry.displayName, cooldownUntil(entry.sentAt)))) return;
  if (button) button.disabled = true;
  try {
    await cancelFriendRequest(entry.requestId);
    search.result = null; search.view = null; search.line = ''; search.searched = false;
    statusAfterRender(COPY.cancelled);
    await refreshFriendsPage();
  } catch (error) {
    if (button) button.disabled = false;
    if (error.code === 'REQUEST_GONE') { statusAfterRender(COPY.gone, true); await refreshFriendsPage(); }
    else status(error.message || 'Could not cancel this request.', true);
  }
}

async function answerRequest(row, accept) {
  const requestId = row.dataset.requestId;
  const name = row.dataset.name || 'They';
  row.querySelectorAll('button').forEach((button) => { button.disabled = true; });
  try {
    if (accept) await acceptFriendRequest(requestId); else await declineFriendRequest(requestId);
    statusAfterRender(accept ? acceptedLine(name) : declinedLine(name));
    await refreshFriendsPage();
  } catch (error) {
    row.querySelectorAll('button').forEach((button) => { button.disabled = false; });
    if (error.code === 'REQUEST_GONE') { statusAfterRender(COPY.gone, true); await refreshFriendsPage(); }
    else if (error.code === 'FRIEND_LIMIT') status(friendLimitLine(name), true);
    else status(error.message || (accept ? 'Could not accept this request.' : COPY.declineFailed), true);
  }
}

function bindRequests() {
  const box = current.box;
  if (!box || !hasRequestFields(state)) return;
  mountSeals(box);
  box.querySelector('.fs-form')?.addEventListener('submit', (event) => { event.preventDefault(); runSearch(); });
  box.querySelector('.fs-input')?.addEventListener('input', () => {
    // Editing the field clears a stale result (the slot keeps its height).
    if (!search.view && !search.line) return;
    search.view = null; search.line = ''; search.result = null;
    paintResult();
    status('');
  });
  box.querySelector('.fs-result')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-fs-action]');
    if (button) searchAction(button.dataset.fsAction, button);
  });
  box.querySelectorAll('.friend-requests .fs-request').forEach((row) => {
    row.querySelector('.fs-accept')?.addEventListener('click', () => answerRequest(row, true));
    row.querySelector('.fs-decline')?.addEventListener('click', () => answerRequest(row, false));
  });
  box.querySelectorAll('.friend-sent .fs-request').forEach((row) => {
    row.querySelector('.fs-cancel')?.addEventListener('click', (event) => {
      const entry = (state.requests.outgoing || []).find((item) => item.requestId === row.dataset.requestId);
      if (entry) cancelRequest(entry, event.currentTarget);
    });
  });
  box.querySelector('.account-requests-input')?.addEventListener('change', async (event) => {
    const input = event.currentTarget;
    try {
      const result = await updateProfile({ requestsOpen: input.checked });
      state.me = result.me;
      const help = box.querySelector('.fs-help');
      if (help) help.textContent = toggleHelp(state.me);
      status(COPY.toggleSaved);
    } catch {
      input.checked = !input.checked;
      status(COPY.toggleFailed, true);
    }
  });
  paintResult();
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
  paintFriendLines(box, datelineDays);
}

// Each friend row's one small ink line (their score on the latest date of
// today and yesterday that you both finished). Fetched after the rows paint, so
// the page never waits on it; any failure just leaves the rows as they were.
let datelineDays = null;
async function loadDateline() {
  const box = current.box;
  try {
    datelineDays = await loadFriendLineDays(localDateKey());
    if (current.box === box) paintFriendLines(box, datelineDays);
  } catch { /* the line is an extra */ }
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
    if (search.afterName) {
      // The name was the only thing in the way of a search: close the sheet and run it.
      const typed = search.afterName;
      search.afterName = '';
      close();
      await reload().catch(() => {});
      const input = current.box?.querySelector('.fs-input');
      if (input) input.value = typed;
      runSearch();
      return;
    }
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
      invite = error.code === 'INVITE_INVALID' ? invalidInviteHtml() : invitePromptHtml('this player', me);
    }
  }
  const notes = [acceptedNote, ...(hasRequestFields(state) ? acceptedNotes(state.requests.accepted || []) : [])].filter(Boolean);
  const note = notes.map((line) => `<p class="account-handle-note" role="status">${escapeHtml(line)}</p>`).join('');
  acceptedNote = '';
  box.innerHTML = `${invite}${note}${friendsBodyHtml({ friends, me, topFriendIds: cachedTopFriendIds(), requests: state.requests, search })}`;
  mountFriendRows();
  if (friends.length) loadDateline();
  bindInvite();
  bindAddFriends();
  bindRequests();
  if (afterRender.message) { status(afterRender.message, afterRender.error); afterRender = { message: '', error: false }; }
  // Opening the page is what clears the badge; the rows themselves stay until
  // they are acted on or expire.
  if (hasRequestFields(state) && state.requests.unseen > 0) markRequestsSeen();
  if (!box.dataset.friendPinBound) {
    box.dataset.friendPinBound = '1';
    box.addEventListener('friend-pin-change', repaintList);
  }
  if (current.edge) current.edge.textContent = knownCount(friends.length);
}

export async function renderFriendsPage(box, { edge = null } = {}) {
  current = { box, edge };
  search = freshSearch();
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
