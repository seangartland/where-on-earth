// Friend search and friend requests: the pure parts. Copy, input handling and
// markup builders for the Passport Friends page. No DOM and no network, so node
// tests can check every string. The page (friends-page.js) wires events.
//
// The client mirrors the worker's HANDLE_PATTERN for instant feedback only;
// the server decides. Saying a string can't be a handle reveals nothing about
// any player, so it is answered locally and spends no lookup.
import { escapeHtml } from '../core/html.js';
import { handleLabel, typedHandle } from '../account/handle.js';

export const HANDLE_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;
export const SENT_SHOWN_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export const COPY = Object.freeze({
  label: 'Find a friend by handle',
  placeholder: 'their handle',
  emptyHelper: "Have a friend's handle? Find them here.",
  typeFirst: 'Type a handle first.',
  format: 'Handles are 3 to 20 letters, numbers or _, starting with a letter.',
  failure: "Couldn't search right now. Try again.",
  expired: 'That result expired. Search again to send your request.',
  outgoingCap: 'You have 20 requests waiting. Cancel one under Sent to send another.',
  friendCap: 'You have 50 friends, the most allowed. Remove one to add someone new.',
  requestsTitle: 'Friend requests',
  requestsNote: "They found you by your handle. They won't be told if you decline.",
  sentTitle: 'Sent',
  gone: 'This request is no longer available.',
  declineFailed: 'Could not decline this request.',
  cancelled: 'Request cancelled.',
  toggleLabel: 'Friend requests by handle',
  toggleSaved: 'Request setting saved',
  toggleFailed: 'Could not save request setting.',
});

// What the player typed, ready to check and send: no leading @, no spaces,
// lowercase. Case never matters to the server, so this is for display and the
// format check only.
export function canonicalTyped(value) {
  return typedHandle(value).toLowerCase();
}

// null when fine, else the line to show. Empty input has its own line.
export function formatProblem(typed) {
  if (!typed) return COPY.typeFirst;
  return HANDLE_PATTERN.test(typed) ? null : COPY.format;
}

export const notFoundLine = (typed) => `No player with @${typed}. Check the spelling, or send an invite link instead.`;

const dateLine = (ms) => new Date(Number(ms)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

export function rateLimitedLine(retryAt) {
  const date = new Date(Number(retryAt));
  if (!Number.isFinite(date.getTime())) return 'Too many searches for now. Try again later.';
  return `Too many searches for now. Try again after ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
}

export const requestSentLine = (name) => `Request sent. ${name} can accept it from their Friends page.`;
export const acceptedLine = (name) => `You and ${name} are now friends.`;
export const declinedLine = (name) => `Request declined. ${name} won't be told.`;
export const friendLimitLine = (name) => `You or ${name} already has 50 friends.`;
export const cancelConfirm = (name, until) => `Cancel your request to ${name}? You won't be able to send ${name} another request until ${dateLine(until)}.`;
// A cancel (like every unaccepted ending) cools down until 30 days after the
// original expiry, which is 60 days after the request was sent.
export const cooldownUntil = (sentAt) => Number(sentAt) + 2 * 30 * DAY;

// How the search result reads, as data. `kind` is the relation (or 'none'/
// 'sent' for the found row before and after the tap). The page paints it.
export function resultView(result, typed, { sent = false } = {}) {
  if (!result) return { kind: 'missing', line: notFoundLine(typed) };
  const name = result.displayName || '';
  const base = { name, handle: result.handle, seal: result.seal, relation: result.relation, friendId: result.friendId };
  switch (result.relation) {
    case 'self': return { ...base, kind: 'self', label: "That's you", line: '' };
    case 'friend': return { ...base, kind: 'friend', label: 'Already friends', action: { id: 'profile', text: 'View profile', text_button: true }, line: '' };
    case 'outgoing': return { ...base, kind: 'outgoing', label: 'Request sent', action: { id: 'cancel', text: 'Cancel request', text_button: true }, line: `Waiting for ${name} to accept.` };
    case 'incoming': return { ...base, kind: 'incoming', action: { id: 'accept', text: 'Accept' }, line: `${name} sent you a friend request.` };
    case 'cooldown': return { ...base, kind: 'cooldown', line: `You can send ${name} another request on ${dateLine(result.retryAt)}.` };
    case 'outgoing_cap': return { ...base, kind: 'outgoing_cap', line: COPY.outgoingCap };
    case 'friend_cap': return { ...base, kind: 'friend_cap', line: COPY.friendCap };
    case 'none':
      if (sent) return { ...base, kind: 'sent', label: 'Request sent', line: requestSentLine(name) };
      return { ...base, kind: 'none', action: { id: 'add', text: 'Add friend' }, line: '' };
    default: return { kind: 'missing', line: notFoundLine(typed) };
  }
}

function sealHtml(seal, name) {
  const disc = escapeHtml(seal?.disc || '');
  const initials = escapeHtml(seal?.initials || '');
  return `<span class="fs-seal" data-disc="${disc}" data-initials="${initials}" data-name="${escapeHtml(name || '')}" aria-hidden="true"></span>`;
}

// Name on the first line, @handle on the second, the action at the trailing
// edge. A row is never rendered without its handle.
function personHtml(name, handle) {
  return `<span class="fs-who"><strong>${escapeHtml(name)}</strong><span class="fs-handle">${escapeHtml(handleLabel(handle))}</span></span>`;
}

function actionHtml(view) {
  const label = view.label ? `<span class="fs-label">${escapeHtml(view.label)}</span>` : '';
  const action = view.action
    ? `<button class="${view.action.text_button ? 'text-button' : 'fs-btn'} fs-action" type="button" data-fs-action="${view.action.id}">${escapeHtml(view.action.text)}</button>`
    : '';
  return `<span class="fs-act">${label}${action}</span>`;
}

export function resultRowHtml(view) {
  if (!view || view.kind === 'missing' || !view.handle) return '';
  return `<div class="fs-row" data-relation="${escapeHtml(view.kind)}">${sealHtml(view.seal, view.name)}${personHtml(view.name, view.handle)}${actionHtml(view)}</div>`;
}

// The search block. The slot keeps one row's height once a lookup has run, so
// the list below never jumps. Find and Enter are the only ways to submit.
export function searchHtml({ hasFriends = true, searched = false, typed = '' } = {}) {
  const helper = hasFriends ? '' : `<p class="account-small-print fs-helper">${escapeHtml(COPY.emptyHelper)}</p>`;
  return `<section class="friend-search" aria-labelledby="fs-label"><label id="fs-label" for="fs-input" class="fs-label-text">${COPY.label}</label>${helper}<form class="fs-form" novalidate><span class="fs-field"><span class="fs-at" aria-hidden="true">@</span><input id="fs-input" class="fs-input" name="handle" type="text" value="${escapeHtml(typed)}" placeholder="${COPY.placeholder}" maxlength="24" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" enterkeyhint="search" inputmode="text"></span><button class="fs-btn fs-find" type="submit">Find</button></form><div class="fs-result${searched ? ' has-result' : ''}" data-searched="${searched ? '1' : '0'}"></div><p class="account-status fs-status" aria-live="polite"></p></section>`;
}

export function sentAgo(sentAt, now = Date.now()) {
  const days = Math.max(0, Math.floor((now - Number(sentAt)) / DAY));
  if (days === 0) return 'sent today';
  if (days === 1) return 'sent yesterday';
  return `sent ${days} days ago`;
}

const usable = (entry) => entry && entry.handle && entry.displayName && entry.requestId;

export function incomingRowHtml(entry, now = Date.now()) {
  if (!usable(entry)) return '';
  return `<li class="fs-request" data-request-id="${escapeHtml(entry.requestId)}" data-name="${escapeHtml(entry.displayName)}">${sealHtml(entry.seal, entry.displayName)}<span class="fs-who"><strong>${escapeHtml(entry.displayName)}</strong><span class="fs-handle">${escapeHtml(handleLabel(entry.handle))}, ${sentAgo(entry.sentAt, now)}</span></span><span class="fs-act"><button class="fs-btn fs-accept" type="button">Accept</button><button class="text-button fs-decline" type="button">Decline</button></span></li>`;
}

export function sentRowHtml(entry, now = Date.now()) {
  if (!usable(entry)) return '';
  return `<li class="fs-request" data-request-id="${escapeHtml(entry.requestId)}" data-name="${escapeHtml(entry.displayName)}" data-sent-at="${Number(entry.sentAt) || 0}">${sealHtml(entry.seal, entry.displayName)}<span class="fs-who"><strong>${escapeHtml(entry.displayName)}</strong><span class="fs-handle">${escapeHtml(handleLabel(entry.handle))}, ${sentAgo(entry.sentAt, now)}</span></span><span class="fs-act"><span class="fs-label">Waiting</span><button class="text-button fs-cancel" type="button">Cancel</button></span></li>`;
}

export function requestsSectionHtml(incoming = [], now = Date.now()) {
  const rows = incoming.map((entry) => incomingRowHtml(entry, now)).filter(Boolean);
  if (!rows.length) return '';
  return `<section class="friend-requests"><div class="traveler-section-head"><h3>${COPY.requestsTitle}</h3><span>${rows.length}</span></div><p class="account-small-print">${COPY.requestsNote}</p><ul class="friends-page-list fs-list">${rows.join('')}</ul></section>`;
}

export function sentSectionHtml(outgoing = [], now = Date.now()) {
  const rows = outgoing.map((entry) => sentRowHtml(entry, now)).filter(Boolean);
  if (!rows.length) return '';
  return `<section class="friend-sent"><div class="traveler-section-head"><h3>${COPY.sentTitle}</h3><span>${rows.length}</span></div><ul class="friends-page-list fs-list">${rows.join('')}</ul></section>`;
}

export function toggleHelp(me = {}) {
  const tag = handleLabel(me.handle);
  return me.requestsOpen === false
    ? "Search won't find you. Only your invite link adds friends."
    : `Anyone with your handle${tag ? ` ${tag}` : ''} can find you and send a request.`;
}

export function requestsRowHtml(me = {}) {
  return `<label class="friends-quiet-row friends-requests-row"><span>${COPY.toggleLabel}<small class="fs-help">${escapeHtml(toggleHelp(me))}</small></span><input class="account-requests-input" type="checkbox" ${me.requestsOpen !== false ? 'checked' : ''}><span class="account-toggle" aria-hidden="true"></span></label>`;
}

// One-time note for acceptances of the player's own requests: up to 3 lines,
// then "and {n} more."
export function acceptedNotes(accepted = []) {
  const list = accepted.filter((entry) => entry?.displayName && entry?.handle);
  const lines = list.slice(0, 3).map((entry) => `${entry.displayName} (${handleLabel(entry.handle)}) accepted your friend request.`);
  if (list.length > 3) lines.push(`and ${list.length - 3} more.`);
  return lines;
}

// The unseen badge: a number, never a bare dot. Capped at 9+ and absent at 0.
export function badgeText(count) {
  const n = Number(count) || 0;
  if (n <= 0) return '';
  return n > 9 ? '9+' : String(n);
}

export function badgeHtml(count, className = 'fs-badge') {
  const text = badgeText(count);
  if (!text) return '';
  const n = Number(count);
  return `<b class="${className}" role="img" aria-label="${n} new on Friends">${text}</b>`;
}

// Whether the worker payload carries the request fields. Without them (an old
// worker) the page is exactly what it was before search existed.
export function hasRequestFields(data) {
  return Boolean(data && typeof data.requests === 'object' && data.requests !== null);
}
