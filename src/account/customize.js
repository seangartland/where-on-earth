// The one identity editor. It is opened from the Passport Identity page and
// returns there; it is not an account view. The save mechanics are unchanged:
// post the complete loadout, mirror the seal into the Sketch line, fold the
// saved loadout into the own-profile cache, then announce the change so the
// Passport card and the home cover repaint from cache before any refetch.
import { accountApi } from './api.js';
import { readAccountSession } from './session.js';
import { renderAvatar, sealConfig } from './avatar.js';
import { bannerId } from './banners.js';
import { syncDrawInk } from '../game/draw-ink.js';
import { applyOwnLoadout } from './friends.js';
import { IDENTITY_CATALOG, identityName } from './identity.js';
import { escapeHtml } from '../core/html.js';
import { SEAL_DISC_MIGRATIONS } from './seal-palette.js';

let screen;
let panel;
let returnFocus;

function authedApi(path, options = {}) {
  return accountApi(path, { ...options, token: readAccountSession()?.sessionToken });
}

function ensureScreen() {
  if (screen) return;
  screen = document.createElement('section');
  screen.className = 'screen account-sheet customize-sheet';
  screen.setAttribute('role', 'presentation');
  screen.innerHTML = '<div class="settings-card glass account-panel" role="dialog" aria-modal="true" aria-labelledby="customize-title"></div>';
  document.getElementById('game').appendChild(screen);
  screen.addEventListener('click', (event) => { if (event.target === screen) closeCustomizer(); });
  panel = screen.querySelector('.account-panel');
}

function status(message, error = false) {
  const line = screen?.querySelector('.account-status');
  if (!line) return;
  line.textContent = message;
  line.classList.toggle('is-error', error);
}

function renderCustomizerLoading() {
  panel.dataset.view = 'customize';
  const sections = Object.entries(IDENTITY_CATALOG.Seal).map(([section, items]) => `<section class="customize-section"><h3 class="customize-section-head">${section}</h3><div class="customize-grid" aria-hidden="true">${'<i></i>'.repeat(items.length)}</div></section>`).join('');
  panel.innerHTML = `<button class="icon-close account-customize-back" aria-label="Close">×</button><section class="traveler-profile customizer customizer-loading" aria-live="polite"><h2 id="customize-title">Customize</h2><div class="customize-strip" aria-hidden="true"><i></i><span><b></b><small></small></span></div><div class="customize-kind-tabs" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="customize-sections customize-scroll" aria-hidden="true">${sections}</div><p>Loading customization…</p></section>`;
  panel.querySelector('.account-customize-back').addEventListener('click', closeCustomizer);
}

function renderCustomizer(profile) {
  syncDrawInk(profile.loadout, profile.displayName);
  const storedDisc = profile.loadout?.avatar?.disc;
  const movedDisc = SEAL_DISC_MIGRATIONS[storedDisc] || null;
  const migrationKey = `woe-seal-colour-moved:${storedDisc}`;
  let showMigration = Boolean(movedDisc);
  try { showMigration &&= localStorage.getItem(migrationKey) !== '1'; } catch { /* storage unavailable: show rather than hide */ }
  const draft = sealConfig(profile.loadout.avatar, profile.displayName); const loadout = { ...profile.loadout }; let kind = 'Seal';
  const earnedRewards = new Set(profile.achievements.map((achievement) => profile.achievementDefinitions.find((item) => item.id === achievement.id)?.reward).filter(Boolean));
  const identityOwned = (type, id) => (type === 'card' && ['true-navy', 'open-field', 'low-tide'].includes(id)) || id === (type === 'title' ? 'traveler' : '')
    || (type === 'title' && ['window-seat', 'aisle-seat'].includes(id) && profile.level >= 2 && (profile.level >= 5 || !profile.loadout.levelTwoTitle || id === profile.loadout.levelTwoTitle))
    || earnedRewards.has(`${type}:${id}`);
  const earnedIds = new Set(profile.achievements.map((item) => item.id));
  const sealOwned = (id) => {
    const [part, value] = id.split(':');
    if (part === 'disc' || id === 'ring:level' || id === 'ring:bronze' || id === 'topper:none') return true;
    if (id === 'ring:silver') return profile.level >= 5;
    if (id === 'ring:gold') return profile.level >= 10;
    if (part === 'topper') return earnedIds.has(value === 'santa-hat' ? 'holiday-santa' : 'holiday-antlers');
    return earnedIds.has({ plane: 'frequent-flyer', compass: 'border-crosser', camera: 'postmarked', mountain: 'around-the-world', star: 'new-stamp' }[value]);
  };
  const isEquipped = (id) => {
    if (kind === 'Seal') { const [part, value] = id.split(':'); return (part === 'topper' ? (draft.topper || 'none') : draft[part]) === value; }
    return loadout[kind === 'Titles' ? 'titleId' : 'cardId'] === id;
  };
  const owned = (id) => kind === 'Seal' ? sealOwned(id) : identityOwned(kind === 'Titles' ? 'title' : 'card', id);
  const preview = (id, name) => {
    if (kind === 'Banners') return `<i class="banner-swatch" data-card="${id}" aria-hidden="true"></i>`;
    if (kind === 'Seal') return `<i class="customize-seal-preview" data-seal-preview="${id}" aria-hidden="true"></i>`;
    return `<i class="identity-preview-title" aria-hidden="true">${escapeHtml(name)}</i>`;
  };
  const sealPreviewLoadout = (part, value) => ({ ...draft, [part]: part === 'topper' && value === 'none' ? null : value });
  const save = async () => {
    try {
      await authedApi('/v1/progression/loadout', { method: 'POST', body: { avatar: draft, titleId: loadout.titleId, cardId: loadout.cardId, outlineId: loadout.outlineId } });
      const savedLoadout = { avatar: { ...draft }, titleId: loadout.titleId, cardId: loadout.cardId, outlineId: loadout.outlineId };
      syncDrawInk({ avatar: draft }, profile.displayName);
      applyOwnLoadout(savedLoadout, profile.displayName);
      window.dispatchEvent(new CustomEvent('progression-loadout-change', { detail: { loadout: savedLoadout } }));
      return true;
    } catch (error) { status(error.code === 'UNOWNED_COSMETIC' ? 'That item is not unlocked.' : 'Could not save customization.', true); return false; }
  };
  const tileHtml = ([id, name, condition]) => `<button type="button" data-identity="${id}" class="${isEquipped(id) ? 'selected' : ''}" ${owned(id) ? '' : 'disabled'}>${preview(id, name)}<span>${escapeHtml(name)}</span><small>${escapeHtml(condition)}</small>${isEquipped(id) ? '<b class="customize-check" aria-label="Equipped">✓</b>' : ''}</button>`;
  const gridHtml = (choices, extraClass = '') => `<div class="customize-grid${extraClass ? ` ${extraClass}` : ''}">${choices.map(tileHtml).join('')}</div>`;
  const redraw = () => {
    panel.dataset.view = 'customize';
    const currentTitle = identityName('Titles', loadout.titleId || 'traveler');
    const strip = `<div class="customize-strip-seal"></div><span><strong>${escapeHtml(profile.displayName || 'Traveler')}</strong><small>${escapeHtml(currentTitle)}</small></span>`;
    const notice = showMigration ? `<p class="customize-migration-note">Your colour moved to ${escapeHtml(movedDisc[0].toUpperCase() + movedDisc.slice(1))} so it shows on every banner and map. <button type="button" class="customize-migration-link">Change it in Customize.</button></p>` : '';
    const body = kind === 'Seal'
      ? `<div class="customize-sections customize-scroll">${Object.entries(IDENTITY_CATALOG.Seal).map(([section, items]) => `<section class="customize-section"><h3 class="customize-section-head">${section}</h3>${gridHtml(items)}</section>`).join('')}</div>`
      : gridHtml(IDENTITY_CATALOG[kind] || [], 'customize-scroll');
    panel.innerHTML = `<button class="icon-close account-customize-back" aria-label="Close">×</button><section class="traveler-profile customizer"><h2 id="customize-title">Customize</h2>${notice}<div class="customize-strip" data-card="${escapeHtml(bannerId(loadout.cardId))}">${strip}</div><div class="customize-kind-tabs">${['Seal', 'Titles', 'Banners'].map((item) => `<button type="button" data-kind="${item}" aria-pressed="${kind === item}">${item}</button>`).join('')}</div>${body}</section>`;
    panel.querySelector('.customize-strip-seal')?.append(renderAvatar(draft, 40, { compact: true, name: profile.displayName, level: profile.level }));
    panel.querySelectorAll('[data-seal-preview]').forEach((el) => {
      const [part, value] = el.dataset.sealPreview.split(':');
      el.append(renderAvatar(sealPreviewLoadout(part, value), 46, { name: profile.displayName, level: profile.level }));
    });
    panel.querySelector('.account-customize-back').addEventListener('click', closeCustomizer);
    panel.querySelector('.customize-migration-link')?.addEventListener('click', () => {
      kind = 'Seal'; showMigration = false;
      try { localStorage.setItem(migrationKey, '1'); } catch { /* storage unavailable */ }
      redraw();
    });
    if (showMigration) try { localStorage.setItem(migrationKey, '1'); } catch { /* storage unavailable */ }
    panel.querySelectorAll('.customize-kind-tabs button').forEach((button) => button.addEventListener('click', () => { kind = button.dataset.kind; redraw(); }));
    panel.querySelectorAll('[data-identity]').forEach((button) => button.addEventListener('click', async () => {
      const id = button.dataset.identity;
      const field = kind === 'Seal' ? id.split(':')[0] : kind === 'Titles' ? 'titleId' : 'cardId';
      const prior = kind === 'Seal' ? draft[field] : loadout[field];
      const value = kind === 'Seal' ? id.split(':')[1] : id;
      if (kind === 'Seal') { draft[field] = field === 'topper' && value === 'none' ? null : value; if (field === 'disc') draft.discChosen = true; }
      else loadout[field] = value;
      if (!await save()) { if (kind === 'Seal') draft[field] = prior; else loadout[field] = prior; }
      redraw();
    }));
  }; redraw();
}

export async function openCustomizer(trigger) {
  returnFocus = trigger || document.activeElement;
  ensureScreen();
  document.getElementById('game').appendChild(screen);
  screen.hidden = false;
  renderCustomizerLoading();
  try { renderCustomizer(await authedApi('/v1/progression')); } catch (error) { status(error.message || 'Could not load profile', true); }
}

export function closeCustomizer() {
  if (!screen) return;
  screen.hidden = true;
  returnFocus?.focus();
}
