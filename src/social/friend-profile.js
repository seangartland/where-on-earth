// One shared social detail. It opens by friend ID from the Passport Friends
// list (and from legitimate deep links such as the results identity chip),
// presents the friend's identity, stats, and achievements, and owns Remove
// friend. It is not an account destination: closing it returns to the surface
// that invoked it.
import { accountApi } from '../account/api.js';
import { readAccountSession } from '../account/session.js';
import { renderAvatar } from '../account/avatar.js';
import { identityCardHtml, mountIdentityCard, statGridHtml } from '../account/identity.js';
import { escapeHtml } from '../core/html.js';
import { loadingErrorHtml } from '../core/loading-skeleton.mjs';

let screen;
let panel;
let returnFocus;

function ensureScreen() {
  if (screen) return;
  screen = document.createElement('section');
  screen.className = 'screen account-sheet social-detail-sheet friend-profile-sheet';
  screen.setAttribute('role', 'presentation');
  screen.innerHTML = '<div class="settings-card glass account-panel" role="dialog" aria-modal="true" aria-labelledby="friend-profile-title"></div>';
  document.getElementById('game').appendChild(screen);
  screen.addEventListener('click', (event) => { if (event.target === screen) closeFriendProfile(); });
  panel = screen.querySelector('.account-panel');
}

function dateLabel(timestamp) {
  return timestamp ? new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

function profileLoadingHtml() {
  panel.dataset.view = 'profile';
  return `<section class="profile-loader" aria-live="polite"><div class="profile-loader-head"><div class="profile-loader-seal" aria-hidden="true"></div><div class="profile-loader-identity" aria-hidden="true"><i></i><b></b></div></div><p class="profile-loader-stage">Loading profile…</p><div class="profile-loader-rows" aria-hidden="true"><i></i><i></i><i></i></div></section>`;
}

function bindBack() {
  panel.querySelector('.account-profile-back')?.addEventListener('click', closeFriendProfile);
}

function removeZoneHtml() {
  return '<div class="traveler-actions friend-remove-zone"><button class="text-button account-remove-friend" type="button">Remove friend</button></div>';
}

function bindRemove(profile, friendId, zone) {
  zone.querySelector('.account-remove-friend')?.addEventListener('click', () => {
    zone.innerHTML = `<span class="account-remove-copy">Remove ${escapeHtml(profile.displayName)}? You'll stop seeing each other's pins.</span><span class="account-remove-actions"><button class="text-button account-remove-friend-confirm" type="button">Remove</button><button class="text-button account-remove-friend-cancel" type="button">Cancel</button></span>`;
    zone.querySelector('.account-remove-friend-cancel')?.addEventListener('click', () => {
      zone.innerHTML = removeZoneHtml();
      bindRemove(profile, friendId, zone);
    });
    zone.querySelector('.account-remove-friend-confirm')?.addEventListener('click', async () => {
      const confirm = zone.querySelector('.account-remove-friend-confirm');
      confirm.disabled = true;
      try {
        await accountApi('/v1/friends/remove', { method: 'POST', body: { friendId }, token: readAccountSession()?.sessionToken });
        window.dispatchEvent(new CustomEvent('friends-list-change'));
        closeFriendProfile();
      } catch (error) {
        confirm.disabled = false;
        const line = panel.querySelector('.account-status');
        if (line) { line.textContent = error.message || 'Could not remove this friend'; line.classList.add('is-error'); }
      }
    });
  });
}

function renderProfile(profile, friendId) {
  const earned = new Map((profile.achievements || []).map((item) => [item.id, item]));
  const definitions = profile.achievementDefinitions || [];
  const visible = definitions.filter((item) => earned.has(item.id)).sort((a, b) => (earned.get(b.id)?.earnedAt || 0) - (earned.get(a.id)?.earnedAt || 0));
  panel.dataset.view = 'profile';
  panel.innerHTML = `<button class="icon-close account-profile-back" aria-label="Back">×</button><section class="traveler-profile friend">${identityCardHtml(profile, { className: 'friend-id-card', nameClass: 'friend-id-name', titleClass: 'friend-id-title', handle: true })}<div class="traveler-stats">${statGridHtml(profile.stats)}</div><section class="traveler-achievement-preview"><div class="traveler-section-head"><h3 id="friend-profile-title">Achievements</h3><span>${earned.size}/${definitions.length}</span></div><ul class="traveler-achievements">${visible.map((item) => { const achievement = earned.get(item.id); return `<li class="${achievement ? 'earned' : 'locked'}"><i aria-hidden="true"></i><div><strong>${escapeHtml(item.name)}</strong><span>${achievement ? `Earned ${dateLabel(achievement.earnedAt)}` : escapeHtml(item.condition)}${item.communityPercentage ? ` · ${item.communityPercentage} earned` : ''}</span></div></li>`; }).join('')}</ul>${removeZoneHtml()}</section><p class="account-status" aria-live="polite"></p></section>`;
  mountIdentityCard(panel.querySelector('.friend-id-card'), profile, { avatarSize: 132 });
  bindBack();
  bindRemove(profile, friendId, panel.querySelector('.friend-remove-zone'));
}

export async function openFriendProfile(friendId, trigger) {
  if (!friendId) return;
  returnFocus = trigger || document.activeElement;
  ensureScreen();
  panel.innerHTML = profileLoadingHtml();
  panel.querySelector('.profile-loader-seal')?.append(renderAvatar({}, 84));
  screen.hidden = false;
  try {
    const profile = await accountApi(`/v1/progression/friend?${new URLSearchParams({ friendId })}`, { token: readAccountSession()?.sessionToken });
    renderProfile(profile, friendId);
  } catch (error) {
    panel.innerHTML = `<button class="icon-close account-profile-back" aria-label="Back">×</button>${loadingErrorHtml('profile')}<p class="account-status is-error" aria-live="polite">${escapeHtml(error.message || 'Could not load profile')}</p>`;
    bindBack();
  }
}

export function closeFriendProfile() {
  if (!screen) return;
  screen.hidden = true;
  returnFocus?.focus();
}
