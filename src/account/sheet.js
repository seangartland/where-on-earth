import { accountApi } from './api.js';
import { firstSignInMerge } from './sync.js';
import { clearAccountSession, readAccountSession, saveAccountSession } from './session.js';
import { ACCOUNT_API } from '../core/config.js';
import { avatarName, renderAvatar, sealConfig } from './avatar.js';
import { bannerId } from './banners.js';
import { DRAW_INKS, isOutlineOwned, syncDrawInk } from '../game/draw-ink.js';
import { loadingErrorHtml, loadingSkeletonHtml } from '../core/loading-skeleton.mjs';

let sheet;
let returnFocus;
let friendsState;
let pendingFriendToken;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

// An installed PWA keeps a storage container separate from any browser
// tab, so a player signed in while browsing never carries that session into
// the installed app on its own. Used to show a one-time sign-in nudge and a
// standalone-only hint in the signed-out view.
export function isStandalonePwa() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true;
}

function sessionToken() {
  return readAccountSession()?.sessionToken;
}

async function friendApi(path, options = {}) {
  return accountApi(path, { ...options, token: sessionToken() });
}

async function readPendingFriendToken() {
  if (pendingFriendToken) return pendingFriendToken;
  const windowValue = window.getPendingFriendToken?.()
    || window.getPendingFriendInvite?.()
    || window.__woePendingFriendToken
    || window.__WOE_PENDING_FRIEND_TOKEN__;
  if (windowValue) return String(windowValue);
  try {
    const friends = await import('./friends.js');
    const value = friends.getPendingFriendToken?.()
      || friends.getPendingFriendInvite?.()
      || friends.pendingFriendToken;
    if (value) return String(value);
  } catch {
    // Lane 2 owns this optional module. The account sheet still works without it.
  }
  return '';
}

async function clearPendingInvite() {
  pendingFriendToken = '';
  window.clearPendingFriendToken?.();
  window.clearPendingFriendInvite?.();
  try {
    const friends = await import('./friends.js');
    friends.clearPendingFriendToken?.();
    friends.clearPendingFriendInvite?.();
  } catch {
    // Lane 2 owns this optional module.
  }
}

function render(state, values = {}) {
  const panel = sheet.querySelector('.account-panel');
  panel.dataset.view = state === 'signed-in' ? 'account' : 'auth';
  const close = '<button class="icon-close account-close" aria-label="Close sign in">×</button>';
  if (state === 'code') {
    panel.innerHTML = `${close}<p class="eyebrow">Check your email</p><h2 id="account-title">Enter your code</h2>
      <p class="account-copy">We sent a 6-digit code to <strong>${escapeHtml(values.email)}</strong>.</p>
      <form class="account-form" data-step="code"><label>6-digit code<input name="code" required maxlength="6" pattern="[0-9]{6}" inputmode="numeric" autocomplete="one-time-code" placeholder="000000"></label>
      <button class="primary" type="submit">Verify and save</button></form><p class="account-status" aria-live="polite"></p>`;
  } else if (state === 'invite' || state === 'invite-name') {
    panel.innerHTML = `${close}<p class="eyebrow">Friend invite</p><h2 id="account-title">Add ${escapeHtml(values.inviterName)} as a friend?</h2>
      <p class="account-copy">You'll see each other's pins after you both play a Daily location.</p>
      ${state === 'invite-name' ? '<form class="account-invite-name"><label for="account-invite-display-name">Your name for friends</label><input id="account-invite-display-name" name="displayName" maxlength="20" placeholder="Add your name" required><button class="primary" type="submit">Save and add</button></form>' : ''}
      <div class="account-invite-actions">${state === 'invite' ? '<button class="primary account-accept" type="button">Add</button>' : ''}<button class="text-button account-not-now" type="button">Not now</button></div>
      <p class="account-status" aria-live="polite"></p>`;
  } else if (state === 'invite-invalid') {
    panel.innerHTML = `${close}<p class="eyebrow">Friend invite</p><h2 id="account-title">This invite link is no longer valid.</h2>
      <button class="primary account-done" type="button">Done</button>`;
  } else if (state === 'signed-in') {
    const me = friendsState?.me || {};
    panel.innerHTML = `${close}<p class="eyebrow">Account</p><h2 id="account-title">Progress saved</h2>
      <p class="account-copy">Signed in as <strong>${escapeHtml(values.emailHint || '')}</strong>. Your progress is now on your account.</p><button class="primary account-open-profile" type="button">Profile</button>
      <section class="account-friends" aria-labelledby="account-friends-title">
        <h3 id="account-friends-title">Friends</h3>
        <label class="account-share-row"><span><strong>Share my Daily pins with friends</strong><small>Turning this off also stops you seeing friends' pins.</small></span><input class="account-share-input" type="checkbox" ${me.sharePins !== false ? 'checked' : ''}><span class="account-toggle" aria-hidden="true"></span></label>
        <button class="primary account-add-friends" type="button">Add friends</button>
      </section>
      <button class="text-button account-link-device" type="button">Link another device</button>
      <p class="account-status" aria-live="polite"></p>
      <button class="primary account-done" type="button">Done</button>
      <button class="account-signout" type="button">Sign out</button>`;
  } else if (state === 'link-device') {
    panel.innerHTML = `${close}<p class="eyebrow">Link another device</p><h2 id="account-title">Enter this code</h2>
      <p class="account-link-code">${escapeHtml(values.code)}</p>
      <p class="account-copy">Good for ${Math.round(values.expiresInSeconds / 60)} minutes.</p>
      <p class="account-copy">On your other device, open Settings, then Account, then "Have a link code?"</p>
      <p class="account-copy">Only enter this on your own device.</p>
      <button class="primary account-done" type="button">Done</button>`;
  } else {
    panel.dataset.email = 'off';
    const inviteCopy = pendingFriendToken ? 'Sign in to accept a friend invite' : 'Keep your passport and scores safe across your devices.';
    const standaloneCopy = isStandalonePwa() ? '<p class="account-copy account-pwa-copy">Already playing in your browser? Sign in the same way here to bring your progress over.</p>' : '';
    panel.innerHTML = `${close}<p class="eyebrow">Where on Earth account</p><h2 id="account-title">Save your progress</h2>
      ${standaloneCopy}
      <p class="account-copy">${inviteCopy}</p>
      <button class="account-google" type="button" disabled>Continue with Google</button>
      <p class="account-google-note">Checking Google sign-in...</p>
      <div class="account-divider"><span>or use email</span></div>
      <form class="account-form" data-step="email"><label>Email address<input name="email" required type="email" autocomplete="email" placeholder="you@example.com"></label>
      <button class="primary" type="submit">Email me a code</button></form><p class="account-email-note">Email sign-in is coming soon.</p>
      <button class="text-button account-link-code-toggle" type="button">Have a link code?</button>
      <form class="account-form account-link-code-form" data-step="link" hidden><label>Code from your other device<input name="code" required maxlength="6" pattern="[0-9]{6}" inputmode="numeric" autocomplete="one-time-code" placeholder="000000"></label>
      <button class="primary" type="submit">Sign in</button></form>
      <p class="account-status" aria-live="polite"></p>`;
  }
  bind(values);
}

function status(message, error = false) {
  const line = sheet.querySelector('.account-status');
  if (!line) return;
  line.textContent = message;
  line.classList.toggle('is-error', error);
}

function loading(button, active, label) {
  button.disabled = active;
  if (active) {
    button.dataset.label = button.textContent;
    button.textContent = label;
  } else button.textContent = button.dataset.label || button.textContent;
}

async function finishSignIn(result) {
  const saved = saveAccountSession(result.session || result, result.user || result.account, readAccountSession() || {});
  await firstSignInMerge();
  window.dispatchEvent(new CustomEvent('account-session-change'));
  return saved;
}

async function showPendingInvite(saved) {
  if (!pendingFriendToken) return false;
  try {
    const [preview, state] = await Promise.all([
      friendApi('/v1/friends/invites/preview', { method: 'POST', body: { token: pendingFriendToken } }),
      friendApi('/v1/friends'),
    ]);
    friendsState = state;
    render('invite', { ...saved, inviterName: preview.inviterName });
  } catch (error) {
    if (error.code === 'INVITE_INVALID') render('invite-invalid');
    else {
      await loadFriends(saved);
      status(error.message || 'Could not load this invite', true);
    }
  }
  return true;
}

async function loadFriends(saved, message = '') {
  try {
    friendsState = await friendApi('/v1/friends');
    render('signed-in', saved);
    if (message) status(message);
  } catch (error) {
    // Unknown, not empty: a fake { friends: [] } here stuck around and
    // rendered a false Friends 0 everywhere after (2026-12-11).
    friendsState = undefined;
    render('signed-in', saved);
    status(error.message || 'Could not load friends', true);
  }
}

async function completeSignIn(result) {
  status('Merging your progress...');
  const saved = await finishSignIn(result);
  if (!await showPendingInvite(saved)) await loadFriends(saved);
}

// The Google path is a plain full-page redirect to the account worker,
// which runs the OAuth round trip and lands back here carrying a one-time
// exchange code in the URL fragment (see consumeAuthReturn). No Google
// script ever loads on this page, so nothing here can be blocked or left
// hanging by a script that never arrives, and there is no in-page prompt
// that can silently show nothing.
function googleSignInUrl() {
  const url = new URL('/v1/auth/google/start', ACCOUNT_API);
  const returnUrl = new URL('/', window.location.origin);
  returnUrl.searchParams.set('accounts', '1');
  if (pendingFriendToken) returnUrl.searchParams.set('friend', pendingFriendToken);
  url.searchParams.set('return', returnUrl.toString());
  return url.toString();
}

async function enableGoogle() {
  const button = sheet.querySelector('.account-google');
  const note = sheet.querySelector('.account-google-note');
  if (!button) return;
  const armRedirect = (noteText) => {
    button.disabled = false;
    note.textContent = noteText;
    button.addEventListener('click', () => { window.location.href = googleSignInUrl(); }, { once: true });
  };
  let health;
  try {
    health = await accountApi('/health');
  } catch {
    // The check itself failed or timed out. The button still gets its real
    // action: the redirect is a browser navigation, which is exactly the
    // path that can succeed when an in-page fetch cannot.
    armRedirect("Couldn't check the sign-in service - tap Continue to try in your browser.");
    return;
  }
  if (health.emailSender === 'resend') sheet.querySelector('.account-panel').dataset.email = 'on';
  if (!health.googleAvailable) {
    note.textContent = 'Google sign-in is turned off right now.';
    return;
  }
  armRedirect('');
}

// After the worker's Google round trip, the browser lands back on the game
// with a one-time exchange code in the URL fragment. Consume it once at
// boot: strip the fragment before anything can read or log it, trade the
// code for the session, and finish the sign-in exactly like the email path.
export async function consumeAuthReturn() {
  const params = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
  const code = params.get('woe_auth');
  if (!code && !params.has('woe_auth_error')) return false;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  if (!code) return false;
  try {
    const result = await accountApi('/v1/auth/exchange', { method: 'POST', body: { code } });
    await finishSignIn(result);
    return true;
  } catch {
    return false;
  }
}

async function saveName() {
  const input = sheet.querySelector('#account-friend-name');
  const displayName = input?.value.trim() || '';
  if (!displayName) {
    status('Add your name first.', true);
    input?.focus();
    return false;
  }
  try {
    const result = await friendApi('/v1/friends/profile', { method: 'POST', body: { displayName } });
    friendsState.me = result.me;
    input.value = result.me.displayName;
    status('Name saved');
    return true;
  } catch (error) {
    status(error.code === 'INVALID_NAME' ? 'Use a name from 1 to 20 characters.' : (error.message || 'Could not save your name'), true);
    input?.focus();
    return false;
  }
}

function clearInviteGlow() {
  sheet.querySelectorAll('.account-invite-copy, .account-invite-share')
    .forEach((button) => button.classList.remove('cta-glow'));
}

function markInviteCopied() {
  clearInviteGlow();
  status('Link copied');
  const copyButton = sheet.querySelector('.account-invite-copy');
  if (!copyButton || copyButton.dataset.copied) return;
  copyButton.dataset.copied = '1';
  const label = copyButton.textContent;
  copyButton.textContent = 'Copied';
  setTimeout(() => { copyButton.textContent = label; delete copyButton.dataset.copied; }, 2500);
}

function showInviteLink(url) {
  const wrap = sheet.querySelector('.account-invite-link');
  const input = sheet.querySelector('.account-invite-link-input');
  const shareButton = sheet.querySelector('.account-invite-share');
  if (!wrap || !input) return;
  input.value = url;
  wrap.hidden = false;
  if (shareButton) shareButton.hidden = !navigator.share;
  status('Invite link ready. Tap Copy, or long-press the link to copy it.');
  // Make the next step obvious: illuminate Copy and Share until one is used,
  // and try an optimistic copy for platforms that allow it outside a tap
  // (iOS Safari refuses; the glow is the path there).
  sheet.querySelectorAll('.account-invite-copy, .account-invite-share')
    .forEach((button) => { if (!button.hidden) button.classList.add('cta-glow'); });
  input.select();
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(inviteMessage(url)).then(
      () => markInviteCopied(),
      () => { /* refused: the illuminated buttons carry it from here */ },
    );
  }
}

function inviteMessage(url) {
  return `Add me as a friend on Where on Earth and compare Daily pins: ${url}`;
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
    if (copied) {
      markInviteCopied();
      return;
    }
  } catch {
    // Fall through to the manual-copy hint; the link stays visible either way.
  }
  status('Could not copy automatically. Long-press the link above to copy it.', true);
}

async function createInvite(button) {
  if (!friendsState?.me?.displayName && !await saveName()) return;
  loading(button, true, 'Making link...');
  try {
    const invite = await friendApi('/v1/friends/invites', { method: 'POST' });
    const url = `${location.origin}/friend-invite/${encodeURIComponent(invite.token)}`;
    loading(button, false);
    showInviteLink(url);
  } catch (error) {
    loading(button, false);
    if (error.code === 'NAME_REQUIRED') {
      status('Add your name first.', true);
      sheet.querySelector('#account-friend-name')?.focus();
    } else if (error.code === 'INVITE_LIMIT') status('You already have too many open invite links.', true);
    else status(error.message || 'Could not create an invite', true);
  }
}

function confirmRemove(row) {
  const friend = friendsState.friends.find((item) => item.friendId === row.dataset.friendId);
  if (!friend) return;
  row.innerHTML = `<span class="account-remove-copy">Remove ${escapeHtml(friend.displayName)}? You'll stop seeing each other's pins.</span><span class="account-remove-actions"><button class="text-button account-remove-confirm" type="button">Remove</button><button class="text-button account-remove-cancel" type="button">Cancel</button></span>`;
  row.querySelector('.account-remove-cancel').addEventListener('click', () => openTravelerProfile());
  row.querySelector('.account-remove-confirm').addEventListener('click', async () => {
    try {
      await friendApi('/v1/friends/remove', { method: 'POST', body: { friendId: friend.friendId } });
      friendsState.friends = friendsState.friends.filter((item) => item.friendId !== friend.friendId);
      await openTravelerProfile();
      status(`${friend.displayName} removed`);
    } catch (error) {
      status(error.message || 'Could not remove this friend', true);
    }
  });
}

function identityName(type, id) {
  return IDENTITY_CATALOG[type]?.find(([itemId]) => itemId === id)?.[1] || avatarName(id);
}

function mountFriendSeals() {
  sheet.querySelectorAll('.friend-page-row').forEach((row) => {
    const friend = friendsState?.friends?.find((item) => item.friendId === row.closest('.friend-page-item')?.dataset.friendId);
    row.querySelector('.friend-page-seal')?.append(renderAvatar(friend?.loadout?.avatar, 42, { compact: true, name: friend?.displayName, level: friend?.level }));
  });
}

function openAddFriendsModal() {
  const modal = sheet.querySelector('.account-add-friend-modal');
  if (!modal) return;
  modal.hidden = false;
  sheet.querySelector('#account-friend-name')?.focus();
}

function closeAddFriendsModal() {
  const modal = sheet.querySelector('.account-add-friend-modal');
  if (modal) modal.hidden = true;
}

function friendsSectionHtml() {
  const me = friendsState?.me || {};
  const friends = friendsState?.friends || [];
  return `<section class="traveler-friends"><div class="traveler-section-head"><h3>Friends</h3><span>${friends.length}</span></div>
    <ul class="friends-page-list">${friends.length ? friends.map((friend) => `<li class="account-friend friend-page-item" data-friend-id="${escapeHtml(friend.friendId)}"><button class="account-friend-profile friend-page-row traveler-card" data-card="${escapeHtml(bannerId(friend.loadout?.cardId))}" type="button"><span class="friend-page-seal"></span><span class="traveler-identity"><strong>${escapeHtml(friend.displayName)}</strong><span>${escapeHtml(identityName('Titles', friend.loadout?.titleId || 'traveler'))}</span></span><b>Level ${Number(friend.level) || 1}</b></button></li>`).join('') : '<li class="account-friends-empty">No friends yet. Invite someone to compare Daily pins.</li>'}</ul>
    <button class="primary account-add-friend" type="button">Add friend</button>
    <div class="account-modal account-add-friend-modal" hidden><div class="account-modal-panel glass" role="dialog" aria-modal="true" aria-labelledby="add-friends-title"><button class="icon-close account-modal-close" aria-label="Close Add friends">×</button><h3 id="add-friends-title">Add friends</h3><form class="account-name-form"><label for="account-friend-name">Your name for friends</label><div class="account-inline-edit"><input id="account-friend-name" name="displayName" maxlength="20" value="${escapeHtml(me.displayName || '')}" placeholder="Add your name" required><button class="text-button" type="submit">Save</button></div></form><button class="primary account-invite" type="button">Invite a friend</button><div class="account-invite-link" hidden><input class="account-invite-link-input" type="text" readonly aria-label="Friend invite link"><div class="account-invite-link-actions"><button class="account-invite-copy" type="button">Copy</button><button class="account-invite-share" type="button" hidden>Share</button></div></div><p class="account-small-print">Links work once and expire in 7 days.</p><p class="account-small-print">Earn 25 XP when a friend joins and finishes their first Daily, up to 5 friends.</p><p class="account-status" aria-live="polite"></p></div></div></section>`;
}

function dateLabel(timestamp) { return timestamp ? new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
function statGrid(stats) {
  return [['Dailies played', stats.dailies], ['Average Daily score', stats.averageScore], ['Best Daily score', stats.bestScore], ['Bullseyes', stats.bullseyes], ['Postcards', stats.postcards], ['Best streak', stats.bestStreak], ['Countries visited', stats.countries]].map(([label, value]) => `<div><strong>${Number(value).toLocaleString()}</strong><span>${label}</span></div>`).join('');
}

function renderProfileLoading() {
  const panel = sheet.querySelector('.account-panel');
  panel.dataset.view = 'profile';
  panel.innerHTML = `<section class="profile-loader" aria-live="polite"><div class="profile-loader-head"><div class="profile-loader-seal" aria-hidden="true"></div><div class="profile-loader-identity" aria-hidden="true"><i></i><b></b></div></div><p class="profile-loader-stage">Loading profile…</p><div class="profile-loader-rows" aria-hidden="true"><i></i><i></i><i></i></div></section>`;
  panel.querySelector('.profile-loader-seal').append(renderAvatar({}, 84));
}

export async function openTravelerProfile(friendId = '') {
  if (!friendId) {
    // The fold (Sean, 2026-12-06): the player's own profile lives in the
    // Passport now, so every own-profile entry point lands there instead.
    // An event, not an import: passport.js imports this module, and the
    // deploy versioning cannot settle a two-way import cycle.
    closeAccountSheet();
    window.dispatchEvent(new CustomEvent('woe-open-passport'));
    return;
  }
  renderProfileLoading();
  try {
    const profile = await friendApi(`/v1/progression/friend?${new URLSearchParams({ friendId })}`);
    const panel = sheet.querySelector('.account-panel');
    const earned = new Map(profile.achievements.map((item) => [item.id, item]));
    const definitions = profile.achievementDefinitions || [];
    const visible = definitions.filter((item) => earned.has(item.id)).sort((a, b) => (earned.get(b.id)?.earnedAt || 0) - (earned.get(a.id)?.earnedAt || 0));
    panel.dataset.view = 'profile';
    panel.innerHTML = `<button class="icon-close account-profile-back" aria-label="Back">×</button><section class="traveler-profile friend"><div class="traveler-card" data-card="${escapeHtml(bannerId(profile.loadout.cardId))}"><div class="traveler-avatar"></div><div class="traveler-identity"><p class="traveler-level">LEVEL ${profile.level}</p><h2>${escapeHtml(profile.displayName)}</h2><p class="traveler-title">${escapeHtml(identityName('Titles', profile.loadout.titleId))}</p></div></div><div class="traveler-stats">${statGrid(profile.stats)}</div><section class="traveler-achievement-preview"><div class="traveler-section-head"><h3>Achievements</h3><span>${earned.size}/${definitions.length}</span></div><ul class="traveler-achievements">${visible.map((item) => { const achievement = earned.get(item.id); return `<li class="${achievement ? 'earned' : 'locked'}"><i aria-hidden="true"></i><div><strong>${escapeHtml(item.name)}</strong><span>${achievement ? `Earned ${dateLabel(achievement.earnedAt)}` : escapeHtml(item.condition)}${item.communityPercentage ? ` · ${item.communityPercentage} earned` : ''}</span></div></li>`; }).join('')}</ul><div class="traveler-actions friend-remove-zone"><button class="text-button account-remove-friend" type="button">Remove friend</button></div></section></section>`;
    panel.querySelector('.traveler-avatar').append(renderAvatar(profile.loadout.avatar, 132, { name: profile.displayName, level: profile.level }));
    panel.querySelector('.account-profile-back').addEventListener('click', () => {
      const passportScreen = document.querySelector('.passport-screen');
      if (passportScreen && !passportScreen.hidden) closeAccountSheet();
      else render('signed-in', readAccountSession() || {});
    });
    panel.querySelector('.account-remove-friend')?.addEventListener('click', (event) => {
      const zone = event.currentTarget.closest('.friend-remove-zone');
      zone.innerHTML = `<span class="account-remove-copy">Remove ${escapeHtml(profile.displayName)}? You'll stop seeing each other's pins.</span><span class="account-remove-actions"><button class="text-button account-remove-friend-confirm" type="button">Remove</button><button class="text-button account-remove-friend-cancel" type="button">Cancel</button></span>`;
      zone.querySelector('.account-remove-friend-cancel').addEventListener('click', () => openTravelerProfile(friendId));
      zone.querySelector('.account-remove-friend-confirm').addEventListener('click', async () => {
        try {
          await friendApi('/v1/friends/remove', { method: 'POST', body: { friendId } });
          friendsState = await friendApi('/v1/friends');
          await openTravelerProfile();
          status(`${profile.displayName} removed`);
        } catch (error) {
          status(error.message || 'Could not remove this friend', true);
        }
      });
    });
  } catch (error) { status(error.message || 'Could not load profile', true); }
}
export const IDENTITY_CATALOG = {
  Seal: {
    Disc: [['disc:navy', 'Navy disc', 'Available now'], ['disc:burgundy', 'Burgundy disc', 'Available now'], ['disc:forest', 'Forest disc', 'Available now'], ['disc:charcoal', 'Charcoal disc', 'Available now']],
    Motif: [['motif:globe', 'Globe motif', 'Available now'], ['motif:plane', 'Plane motif', 'Earn Frequent Flyer'], ['motif:compass', 'Compass motif', 'Earn Border Crosser'], ['motif:camera', 'Camera motif', 'Earn Postmarked'], ['motif:mountain', 'Mountain motif', 'Earn Around the World'], ['motif:star', 'Star motif', 'Earn New Stamp']],
    Ring: [['ring:level', 'Level ring', 'Available now'], ['ring:bronze', 'Bronze ring', 'Available now'], ['ring:silver', 'Silver ring', 'Reach Level 5'], ['ring:gold', 'Gold ring', 'Reach Level 10']],
    Topper: [['topper:none', 'No topper', 'Available now'], ['topper:santa-hat', 'Santa hat', 'Complete a Holiday Daily'], ['topper:antlers', 'Antlers', 'Complete a Holiday Daily']],
  },
  Titles: [['traveler', 'Traveler', 'Available now'], ['window-seat', 'Window Seat', 'Choose at Level 2; both at Level 5'], ['aisle-seat', 'Aisle Seat', 'Choose at Level 2; both at Level 5'], ['day-tripper', 'Day Tripper', 'Earn First Departure'], ['weekender', 'Weekender', 'Earn One Week Abroad'], ['globetrotter', 'Globetrotter', 'Earn No Fixed Address'], ['postmarked', 'Postmarked', 'Earn Postmarked'], ['sharp-eye', 'Sharp Eye', 'Earn Sharp Eye'], ['dead-reckoner', 'Dead Reckoner', 'Earn Perfect Itinerary'], ['border-crosser', 'Border Crosser', 'Earn Border Crosser'], ['early-explorer', 'Early Explorer', 'Earn Continental Breakfast'], ['frequent-flyer', 'Frequent Flyer', 'Earn Frequent Flyer'], ['grateful-traveler', 'Grateful Traveler', 'Earn Thanksgiving 2026'], ['sleigh-captain', 'Sleigh Captain', 'Earn Christmas 2026']],
  Outline: [['ink-pink', 'Pink', 'Available now'], ['ink-orange', 'Orange', 'Available now'], ['ink-gold', 'Gold', 'Available now'], ['ink-blue', 'Blue', 'Reach Level 5'], ['ink-violet', 'Violet', 'Reach Level 10'], ['ink-lime', 'Lime', 'Earn Sharp Eye'], ['ink-red', 'Red', 'Earn Around the World']],
  Banners: [['true-navy', 'True Navy', 'Available now'], ['open-field', 'Open Field', 'Available now'], ['low-tide', 'Low Tide', 'Available now'], ['return-ticket', 'Return Ticket', 'Earn Return Ticket'], ['regular-route', 'Regular Route', 'Earn Regular Route'], ['seasoned-traveler', 'Seasoned Traveler', 'Earn Seasoned Traveler'], ['right-on-the-map', 'Right on the Map', 'Earn Right on the Map'], ['five-star-landing', 'Five-Star Landing', 'Earn Five-Star Landing'], ['high-flyer', 'High-Flyer', 'Earn High-Flyer'], ['worldly', 'Worldly', 'Earn Worldly'], ['around-the-world', 'Around the World', 'Earn Around the World'], ['harvest', 'Harvest', 'Earn Thanksgiving 2026'], ['winter-post', 'Winter Post', 'Earn Christmas 2026']],
};
function renderCustomizer(profile) {
  syncDrawInk(profile.loadout);
  const panel = sheet.querySelector('.account-panel'); const draft = sealConfig(profile.loadout.avatar, profile.displayName); const loadout = { ...profile.loadout }; let kind = 'Seal';
  const earnedRewards = new Set(profile.achievements.map((achievement) => profile.achievementDefinitions.find((item) => item.id === achievement.id)?.reward).filter(Boolean));
  const identityOwned = (type, id) => (type === 'card' && ['true-navy', 'open-field', 'low-tide'].includes(id)) || id === (type === 'title' ? 'traveler' : '')
    || (type === 'title' && ['window-seat', 'aisle-seat'].includes(id) && profile.level >= 2 && (profile.level >= 5 || !profile.loadout.levelTwoTitle || id === profile.loadout.levelTwoTitle))
    || earnedRewards.has(`${type}:${id}`);
  const earnedIds = new Set(profile.achievements.map((item) => item.id));
  const sealOwned = (id) => {
    const [part, value] = id.split(':');
    if (part === 'disc' || id === 'motif:globe' || id === 'ring:level' || id === 'ring:bronze' || id === 'topper:none') return true;
    if (id === 'ring:silver') return profile.level >= 5;
    if (id === 'ring:gold') return profile.level >= 10;
    if (part === 'topper') return earnedIds.has(value === 'santa-hat' ? 'holiday-santa' : 'holiday-antlers');
    return earnedIds.has({ plane: 'frequent-flyer', compass: 'border-crosser', camera: 'postmarked', mountain: 'around-the-world', star: 'new-stamp' }[value]);
  };
  const isEquipped = (id) => {
    if (kind === 'Seal') { const [part, value] = id.split(':'); return (part === 'topper' ? (draft.topper || 'none') : draft[part]) === value; }
    return loadout[kind === 'Titles' ? 'titleId' : kind === 'Banners' ? 'cardId' : 'outlineId'] === id;
  };
  const owned = (id) => kind === 'Seal' ? sealOwned(id) : kind === 'Outline' ? isOutlineOwned(id, profile.level, earnedIds) : identityOwned(kind === 'Titles' ? 'title' : 'card', id);
  const preview = (id, name) => {
    if (kind === 'Banners') return `<i class="banner-swatch" data-card="${id}" aria-hidden="true"></i>`;
    if (kind === 'Outline') return `<i class="outline-swatch" aria-hidden="true" style="--outline-ink:${DRAW_INKS.find(([inkId]) => inkId === id)?.[2]}"></i>`;
    if (kind === 'Seal') return `<i class="customize-seal-preview" data-seal-preview="${id}" aria-hidden="true"></i>`;
    return `<i class="identity-preview-title" aria-hidden="true">${escapeHtml(name)}</i>`;
  };
  const sealPreviewLoadout = (part, value) => ({ ...draft, [part]: part === 'topper' && value === 'none' ? null : value });
  const save = async () => {
    try {
      await friendApi('/v1/progression/loadout', { method: 'POST', body: { avatar: draft, titleId: loadout.titleId, cardId: loadout.cardId, outlineId: loadout.outlineId } });
      syncDrawInk(loadout);
      window.dispatchEvent(new CustomEvent('progression-loadout-change'));
      return true;
    } catch (error) { status(error.code === 'UNOWNED_COSMETIC' ? 'That item is not unlocked.' : 'Could not save customization.', true); return false; }
  };
  const tileHtml = ([id, name, condition]) => `<button type="button" data-identity="${id}" class="${isEquipped(id) ? 'selected' : ''}" ${owned(id) ? '' : 'disabled'}>${preview(id, name)}<span>${escapeHtml(name)}</span><small>${escapeHtml(condition)}</small>${isEquipped(id) ? '<b class="customize-check" aria-label="Equipped">✓</b>' : ''}</button>`;
  const gridHtml = (choices, extraClass = '') => `<div class="customize-grid${extraClass ? ` ${extraClass}` : ''}">${choices.map(tileHtml).join('')}</div>`;
  const redraw = () => {
    panel.dataset.view = 'customize';
    const currentTitle = identityName('Titles', loadout.titleId || 'traveler');
    const strip = kind === 'Outline' ? `<i class="outline-swatch customize-strip-ink" style="--outline-ink:${DRAW_INKS.find(([id]) => id === loadout.outlineId)?.[2]}"></i>` : `<div class="customize-strip-seal"></div><span><strong>${escapeHtml(profile.displayName || 'Traveler')}</strong><small>${escapeHtml(currentTitle)}</small></span><i class="banner-swatch customize-strip-banner" data-card="${loadout.cardId || 'true-navy'}"></i>`;
    const body = kind === 'Seal'
      ? `<div class="customize-sections customize-scroll">${Object.entries(IDENTITY_CATALOG.Seal).map(([section, items]) => `<section class="customize-section"><h3 class="customize-section-head">${section}</h3>${gridHtml(items)}</section>`).join('')}</div>`
      : gridHtml(IDENTITY_CATALOG[kind] || [], 'customize-scroll');
    panel.innerHTML = `<button class="icon-close account-customize-back" aria-label="Close">×</button><section class="traveler-profile customizer"><h2>Customize</h2><div class="customize-strip">${strip}</div><div class="customize-kind-tabs">${['Seal', 'Titles', 'Banners', 'Outline'].map((item) => `<button type="button" data-kind="${item}" aria-pressed="${kind === item}">${item === 'Outline' ? 'Ink' : item}</button>`).join('')}</div>${body}</section>`;
    panel.querySelector('.customize-strip-seal')?.append(renderAvatar(draft, 40, { compact: true, name: profile.displayName, level: profile.level }));
    panel.querySelectorAll('[data-seal-preview]').forEach((el) => {
      const [part, value] = el.dataset.sealPreview.split(':');
      el.append(renderAvatar(sealPreviewLoadout(part, value), 46, { name: profile.displayName, level: profile.level }));
    });
    panel.querySelector('.account-customize-back').addEventListener('click', closeAccountSheet);
    panel.querySelectorAll('.customize-kind-tabs button').forEach((button) => button.addEventListener('click', () => { kind = button.dataset.kind; redraw(); }));
    panel.querySelectorAll('[data-identity]').forEach((button) => button.addEventListener('click', async () => {
      const id = button.dataset.identity;
      const field = kind === 'Seal' ? id.split(':')[0] : kind === 'Titles' ? 'titleId' : kind === 'Banners' ? 'cardId' : 'outlineId';
      const prior = kind === 'Seal' ? draft[field] : loadout[field];
      const value = kind === 'Seal' ? id.split(':')[1] : id;
      if (kind === 'Seal') draft[field] = field === 'topper' && value === 'none' ? null : value;
      else loadout[field] = value;
      if (!await save()) { if (kind === 'Seal') draft[field] = prior; else loadout[field] = prior; }
      redraw();
    }));
  }; redraw();
}

function renderCustomizerLoading() {
  const panel = sheet.querySelector('.account-panel');
  panel.dataset.view = 'customize';
  const sections = Object.entries(IDENTITY_CATALOG.Seal).map(([section, items]) => `<section class="customize-section"><h3 class="customize-section-head">${section}</h3><div class="customize-grid" aria-hidden="true">${'<i></i>'.repeat(items.length)}</div></section>`).join('');
  panel.innerHTML = `<button class="icon-close account-customize-back" aria-label="Close">×</button><section class="traveler-profile customizer customizer-loading" aria-live="polite"><h2>Customize</h2><div class="customize-strip" aria-hidden="true"><i></i><span><b></b><small></small></span><i></i></div><div class="customize-kind-tabs" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="customize-sections customize-scroll" aria-hidden="true">${sections}</div><p>Loading customization…</p></section>`;
  panel.querySelector('.account-customize-back').addEventListener('click', closeAccountSheet);
}

function bind(values) {
  sheet.querySelector('.account-close')?.addEventListener('click', closeAccountSheet);
  sheet.querySelector('.account-done')?.addEventListener('click', closeAccountSheet);
  sheet.querySelector('.account-signout')?.addEventListener('click', () => {
    clearAccountSession();
    window.dispatchEvent(new CustomEvent('account-session-change'));
    render('email', {});
    enableGoogle();
  });
  sheet.querySelector('.account-add-friends')?.addEventListener('click', (event) => openFriendsSheet(event.currentTarget));
  sheet.querySelector('.account-link-device')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    loading(button, true, 'Getting code...');
    try {
      const result = await friendApi('/v1/auth/transfer-code', { method: 'POST' });
      render('link-device', result);
    } catch (error) {
      loading(button, false);
      status(error.message || 'Could not get a code', true);
    }
  });
  sheet.querySelector('.account-link-code-toggle')?.addEventListener('click', (event) => {
    const form = sheet.querySelector('.account-link-code-form');
    if (!form) return;
    form.hidden = !form.hidden;
    if (!form.hidden) form.querySelector('input')?.focus();
  });
  sheet.querySelector('.account-link-code-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    const code = String(new FormData(form).get('code')).trim();
    loading(button, true, 'Signing in...');
    try {
      const result = await accountApi('/v1/auth/transfer', { method: 'POST', body: { code } });
      await completeSignIn(result);
    } catch (error) {
      loading(button, false);
      status(error.message || "That code didn't work. Check it and try again.", true);
    }
  });
  sheet.querySelector('.account-not-now')?.addEventListener('click', closeAccountSheet);
  sheet.querySelector('.account-accept')?.addEventListener('click', async (event) => {
    if (!friendsState?.me?.displayName) {
      render('invite-name', values);
      sheet.querySelector('#account-invite-display-name')?.focus();
      return;
    }
    const button = event.currentTarget;
    loading(button, true, 'Adding...');
    try {
      await friendApi('/v1/friends/invites/accept', { method: 'POST', body: { token: pendingFriendToken } });
      await clearPendingInvite();
      await loadFriends(readAccountSession() || {}, `${values.inviterName} added`);
    } catch (error) {
      loading(button, false);
      if (error.code === 'INVITE_INVALID') render('invite-invalid');
      else if (error.code === 'FRIEND_LIMIT') status('You or this friend already has 50 friends.', true);
      else if (error.code === 'SELF_INVITE') status("You can't accept your own invite.", true);
      else if (error.code === 'NAME_REQUIRED') {
        render('invite-name', values);
        sheet.querySelector('#account-invite-display-name')?.focus();
      } else status(error.message || 'Could not add this friend', true);
    }
  });
  sheet.querySelector('.account-invite-name')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    const displayName = String(new FormData(form).get('displayName')).trim();
    loading(button, true, 'Saving...');
    try {
      await friendApi('/v1/friends/profile', { method: 'POST', body: { displayName } });
      await friendApi('/v1/friends/invites/accept', { method: 'POST', body: { token: pendingFriendToken } });
      await clearPendingInvite();
      await loadFriends(readAccountSession() || {}, `${values.inviterName} added`);
    } catch (error) {
      loading(button, false);
      if (error.code === 'INVALID_NAME') status('Use a name from 1 to 20 characters.', true);
      else if (error.code === 'INVITE_INVALID') render('invite-invalid');
      else if (error.code === 'FRIEND_LIMIT') status('You or this friend already has 50 friends.', true);
      else if (error.code === 'SELF_INVITE') status("You can't accept your own invite.", true);
      else status(error.message || 'Could not add this friend', true);
    }
  });
  sheet.querySelector('.account-name-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    await saveName();
  });
  sheet.querySelector('.account-invite')?.addEventListener('click', (event) => createInvite(event.currentTarget));
  sheet.querySelector('.account-open-profile')?.addEventListener('click', () => openTravelerProfile());
  sheet.querySelector('.account-add-friend')?.addEventListener('click', () => openAddFriendsModal());
  sheet.querySelector('.account-modal-close')?.addEventListener('click', () => closeAddFriendsModal());
  const addFriendsModal = sheet.querySelector('.account-add-friend-modal');
  addFriendsModal?.addEventListener('click', (event) => { if (event.target === addFriendsModal) closeAddFriendsModal(); });
  sheet.querySelectorAll('.account-friend-profile').forEach((button) => button.addEventListener('click', () => openTravelerProfile(button.closest('.account-friend').dataset.friendId)));
  sheet.querySelector('.account-invite-copy')?.addEventListener('click', (event) => {
    event.preventDefault();
    const input = sheet.querySelector('.account-invite-link-input');
    if (input?.value) copyInviteLinkNow(input);
  });
  sheet.querySelector('.account-invite-share')?.addEventListener('click', async (event) => {
    event.preventDefault();
    const input = sheet.querySelector('.account-invite-link-input');
    if (!input?.value) return;
    try {
      // No separate url field: iOS Messages drops the text when both are
      // present and sends the bare link. The message text carries the URL.
      await navigator.share({ title: 'Where on Earth?', text: inviteMessage(input.value) });
      clearInviteGlow();
    } catch (error) {
      if (error.name !== 'AbortError') status('Could not share automatically. Long-press the link above to copy it.', true);
    }
  });
  sheet.querySelectorAll('.account-remove').forEach((button) => button.addEventListener('click', () => confirmRemove(button.closest('.account-friend'))));
  sheet.querySelector('.account-share-input')?.addEventListener('change', async (event) => {
    const input = event.currentTarget;
    try {
      const result = await friendApi('/v1/friends/profile', { method: 'POST', body: { sharePins: input.checked } });
      friendsState.me = result.me;
      status('Sharing preference saved');
    } catch (error) {
      input.checked = !input.checked;
      status(error.message || 'Could not save sharing preference', true);
    }
  });
  const form = sheet.querySelector('.account-form');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    const data = new FormData(form);
    if (form.dataset.step === 'email') {
      loading(button, true, 'Sending code...');
      try {
        const email = String(data.get('email')).trim().toLowerCase();
        await accountApi('/v1/auth/email/send', { method: 'POST', body: { email } });
        render('code', { email });
        sheet.querySelector('input')?.focus();
      } catch (error) {
        loading(button, false);
        status(error.message || 'Could not send a code', true);
      }
      return;
    }
    loading(button, true, 'Checking code...');
    try {
      const result = await accountApi('/v1/auth/email/verify', {
        method: 'POST', body: { email: values.email, code: String(data.get('code')) },
      });
      await completeSignIn(result);
    } catch (error) {
      loading(button, false);
      status(error.message || 'That code did not work', true);
    }
  });
}

function ensureSheet() {
  if (sheet) return;
  sheet = document.createElement('section');
  sheet.className = 'screen account-sheet';
  sheet.setAttribute('role', 'presentation');
  sheet.innerHTML = '<div class="settings-card glass account-panel" role="dialog" aria-modal="true" aria-labelledby="account-title"></div>';
  document.getElementById('game').appendChild(sheet);
  sheet.addEventListener('click', (event) => { if (event.target === sheet) closeAccountSheet(); });
}

export async function openAccountSheet(trigger) {
  returnFocus = trigger || document.activeElement;
  ensureSheet();
  const session = readAccountSession();
  // Paint this view before unhiding: the panel keeps whatever was last in
  // it (friends, profile), and unhiding first flashed that old view while
  // the network calls ran.
  render(session?.sessionToken ? 'signed-in' : 'email', session || {});
  sheet.hidden = false;
  pendingFriendToken = await readPendingFriendToken();
  if (!session?.sessionToken) {
    render('email', session || {});
    enableGoogle();
  } else if (!await showPendingInvite(session)) await loadFriends(session);
  sheet.querySelector('input, button')?.focus();
}

export async function openProfileSheet(trigger) {
  returnFocus = trigger || document.activeElement;
  ensureSheet();
  sheet.querySelector('.account-panel').innerHTML = '<p class="account-copy">Loading profile…</p>';
  sheet.hidden = false;
  await openTravelerProfile();
}

export async function openFriendProfile(friendId, trigger) {
  await openAccountSheet(trigger);
  await openTravelerProfile(friendId);
}

export function titleNameFor(loadout) { return identityName('Titles', loadout?.titleId || 'traveler'); }

// The Passport's Customize and cabinet buttons open the sheet straight at
// those views; their back buttons return through openTravelerProfile(),
// which lands back on the Passport (the fold, Sean, 2026-12-06).
export async function openCustomizerSheet(trigger) {
  returnFocus = trigger || document.activeElement;
  ensureSheet();
  document.getElementById('game').appendChild(sheet);
  sheet.hidden = false;
  renderCustomizerLoading();
  try { renderCustomizer(await friendApi('/v1/progression')); } catch (error) { status(error.message || 'Could not load profile', true); }
}

// The Passport friends section's Add friends button lands here: the sheet's
// friends view carries the list, the add-friend modal and the invite flow
// that used to live inside the own-profile page.
export async function openFriendsSheet(trigger) {
  returnFocus = trigger || document.activeElement;
  ensureSheet();
  const panel = sheet.querySelector('.account-panel');
  panel.dataset.view = 'friends';
  const head = '<button class="icon-close account-friends-back" aria-label="Back">×</button><p class="eyebrow">Where on Earth account</p><h2 id="account-title">Friends</h2>';
  if (!friendsState) panel.innerHTML = head + loadingSkeletonHtml('friends');
  sheet.hidden = false;
  panel.querySelector('.account-friends-back')?.addEventListener('click', () => closeAccountSheet());
  if (!friendsState) {
    try { friendsState = await friendApi('/v1/friends'); } catch { friendsState = undefined; }
  }
  panel.innerHTML = head + (friendsState ? friendsSectionHtml() : loadingErrorHtml('friends'));
  panel.querySelector('.account-friends-back').addEventListener('click', () => closeAccountSheet());
  mountFriendSeals();
  bind(readAccountSession() || {});
}

export function closeAccountSheet() {
  if (!sheet) return;
  sheet.hidden = true;
  returnFocus?.focus();
}
