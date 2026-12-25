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
import { applyOwnLoadout, saveHandle, updateProfile } from './friends.js';
import { HANDLE_HELP, handleErrorView, handleLabel, typedHandle } from './handle.js';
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
  panel.innerHTML = `<button class="icon-close account-customize-back" aria-label="Close">×</button><section class="traveler-profile customizer customizer-loading" aria-live="polite"><h2 id="customize-title">Customize</h2><div class="customize-strip" aria-hidden="true"><i></i><span><b></b><small></small></span></div><div class="customize-kind-tabs" aria-hidden="true"><i></i><i></i><i></i></div><div class="customize-sections customize-scroll" aria-hidden="true">${sections}</div><p>Loading customization…</p></section>`;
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
  // The handle has its own section and Save, so a rejected handle never touches
  // the loadout or name edits. handleNote carries the last result across redraws.
  let handle = typeof profile.handle === 'string' ? profile.handle : ''; let handleNote = null;
  const earnedRewards = new Set(profile.achievements.map((achievement) => profile.achievementDefinitions.find((item) => item.id === achievement.id)?.reward).filter(Boolean));
  const identityOwned = (type, id) => (type === 'card' && ['true-navy', 'open-field', 'low-tide'].includes(id)) || id === (type === 'title' ? 'traveler' : '')
    || (type === 'title' && ['window-seat', 'aisle-seat'].includes(id) && profile.level >= 2 && (profile.level >= 5 || !profile.loadout.levelTwoTitle || id === profile.loadout.levelTwoTitle))
    || earnedRewards.has(`${type}:${id}`);
  const earnedIds = new Set(profile.achievements.map((item) => item.id));
  const sealOwned = (id) => {
    const [part, value] = id.split(':');
    if (part === 'disc' || id === 'ring:level' || id === 'ring:bronze') return true;
    if (id === 'ring:silver') return profile.level >= 5;
    if (id === 'ring:gold') return profile.level >= 10;
    return earnedIds.has({ plane: 'frequent-flyer', compass: 'border-crosser', camera: 'postmarked', mountain: 'around-the-world', star: 'new-stamp' }[value]);
  };
  const isEquipped = (id) => {
    if (kind === 'Seal') { const [part, value] = id.split(':'); return draft[part] === value; }
    return loadout[kind === 'Titles' ? 'titleId' : 'cardId'] === id;
  };
  const owned = (id) => kind === 'Seal' ? sealOwned(id) : identityOwned(kind === 'Titles' ? 'title' : 'card', id);
  const preview = (id) => {
    if (kind === 'Banners') return `<i class="banner-swatch" data-card="${id}" aria-hidden="true"></i>`;
    if (kind === 'Seal') return `<i class="customize-seal-preview" data-seal-preview="${id}" aria-hidden="true"></i>`;
    if (kind === 'Titles') return '';
    return '';
  };
  const sealPreviewLoadout = (part, value) => ({ ...draft, [part]: value });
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
  const tileHtml = ([id, name, condition]) => `<button type="button" data-identity="${id}" class="${isEquipped(id) ? 'selected' : ''}" ${owned(id) ? '' : 'disabled'}>${preview(id)}<span>${escapeHtml(name)}</span>${owned(id) ? '' : `<small>${escapeHtml(condition)}</small>`}${isEquipped(id) ? '<b class="customize-check" aria-label="Equipped">✓</b>' : ''}</button>`;
  const gridHtml = (choices, extraClass = '') => `<div class="customize-grid${extraClass ? ` ${extraClass}` : ''}">${choices.map(tileHtml).join('')}</div>`;
  const listHtml = (choices) => `<div class="customize-list customize-scroll">${choices.map(tileHtml).join('')}</div>`;
  const handleSectionHtml = () => {
    const suggestions = (handleNote?.suggestions || []).map((item) => `<button type="button" class="customize-handle-suggestion" data-handle="${escapeHtml(item)}">${escapeHtml(handleLabel(item))}</button>`).join('');
    return `<section class="customize-handle"><label for="customize-handle-input">Handle</label><form class="customize-handle-form" novalidate><span class="customize-handle-at" aria-hidden="true">@</span><input id="customize-handle-input" class="customize-handle-input" maxlength="21" autocapitalize="none" autocorrect="off" spellcheck="false" value="${escapeHtml(handle)}" aria-describedby="customize-handle-help"><button type="submit" class="primary customize-handle-save">Save</button></form><p id="customize-handle-help" class="account-small-print customize-handle-help">${HANDLE_HELP}</p><p class="customize-handle-status${handleNote?.error ? ' is-error' : ''}" aria-live="polite">${escapeHtml(handleNote?.message || '')}</p>${suggestions ? `<div class="customize-handle-suggestions">${suggestions}</div>` : ''}</section>`;
  };
  const bindHandle = () => {
    const input = panel.querySelector('.customize-handle-input');
    if (!input) return;
    panel.querySelectorAll('.customize-handle-suggestion').forEach((button) => button.addEventListener('click', () => {
      input.value = button.dataset.handle; input.focus(); // fills the field; it still needs Save
    }));
    panel.querySelector('.customize-handle-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const typed = typedHandle(input.value);
      const button = event.currentTarget.querySelector('.customize-handle-save');
      if (button.disabled) return;
      button.disabled = true; button.classList.add('is-saving'); button.setAttribute('aria-label', 'Saving');
      try {
        const result = await saveHandle(typed);
        handle = result?.handle || typed;
        profile.handle = handle;
        handleNote = { message: `Saved. Your handle is ${handleLabel(handle)}.`, error: false, suggestions: [] };
        window.dispatchEvent(new CustomEvent('account-session-change'));
      } catch (error) {
        const view = handleErrorView(error, typed);
        handle = typed;
        handleNote = { ...view, error: true };
      }
      redraw();
    });
  };
  const redraw = () => {
    panel.dataset.view = 'customize';
    const currentTitle = identityName('Titles', loadout.titleId || 'traveler');
    const strip = `<div class="customize-strip-seal"></div><span><strong>${escapeHtml(profile.displayName || 'Traveler')}</strong><small>${escapeHtml(currentTitle)}</small></span><button type="button" class="customize-name-edit">Edit</button>`;
    const notice = showMigration ? `<p class="customize-migration-note">Your colour moved to ${escapeHtml(movedDisc[0].toUpperCase() + movedDisc.slice(1))} so it shows on every banner and map. <button type="button" class="customize-migration-link">Change it in Customize.</button></p>` : '';
    const body = kind === 'Seal'
      ? `<div class="customize-sections customize-scroll">${Object.entries(IDENTITY_CATALOG.Seal).map(([section, items]) => `<section class="customize-section"><h3 class="customize-section-head">${section}</h3>${gridHtml(items)}</section>`).join('')}</div>`
      : kind === 'Titles'
        ? listHtml(IDENTITY_CATALOG.Titles || [])
        : gridHtml(IDENTITY_CATALOG[kind] || [], 'customize-scroll');
    panel.innerHTML = `<button class="icon-close account-customize-back" aria-label="Close">×</button><section class="traveler-profile customizer"><h2 id="customize-title">Customize</h2>${notice}<div class="customize-strip" data-card="${escapeHtml(bannerId(loadout.cardId))}">${strip}</div>${handleSectionHtml()}<div class="customize-kind-tabs">${['Seal', 'Titles', 'Banners'].map((item) => `<button type="button" data-kind="${item}" aria-pressed="${kind === item}">${item}</button>`).join('')}</div>${body}</section>`;
    panel.querySelector('.customize-strip-seal')?.append(renderAvatar(draft, 40, { compact: true, name: profile.displayName, level: profile.level }));
    panel.querySelectorAll('[data-seal-preview]').forEach((el) => {
      const [part, value] = el.dataset.sealPreview.split(':');
      el.append(renderAvatar(sealPreviewLoadout(part, value), 46, { name: profile.displayName, level: profile.level }));
    });
    panel.querySelector('.account-customize-back').addEventListener('click', closeCustomizer);
    panel.querySelector('.customize-name-edit').addEventListener('click', () => {
      const stripElement = panel.querySelector('.customize-strip');
      const originalName = profile.displayName || '';
      const originalInitials = /^[A-Za-z]{1,2}$/.test(profile.loadout?.avatar?.initials || '') ? profile.loadout.avatar.initials.toUpperCase() : '';
      stripElement.className = 'customize-strip customize-strip-editing';
      stripElement.innerHTML = '<div class="customize-strip-seal"></div><div class="customize-name-fields"><label>Display name<input class="customize-display-name" maxlength="20" value=""></label><label>Badge letters<input class="customize-badge-letters" maxlength="2" autocapitalize="characters" value=""></label></div><div class="customize-name-actions"><button type="button" class="primary customize-name-save">Save</button><button type="button" class="text-button customize-name-cancel">Cancel</button></div>';
      const seal = stripElement.querySelector('.customize-strip-seal');
      const nameInput = stripElement.querySelector('.customize-display-name');
      const lettersInput = stripElement.querySelector('.customize-badge-letters');
      nameInput.value = originalName;
      lettersInput.value = originalInitials;
      const paintPreview = () => {
        const name = nameInput.value.trim() || originalName;
        const letters = lettersInput.value.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase();
        if (lettersInput.value !== letters) lettersInput.value = letters;
        seal.replaceChildren(renderAvatar({ ...draft, initials: letters || null }, 40, { compact: true, name, level: profile.level }));
      };
      paintPreview();
      nameInput.addEventListener('input', paintPreview);
      lettersInput.addEventListener('input', paintPreview);
      stripElement.querySelector('.customize-name-cancel').addEventListener('click', redraw);
      stripElement.querySelector('.customize-name-save').addEventListener('click', async () => {
        const displayName = nameInput.value.trim();
        const initials = lettersInput.value.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase();
        if (!displayName) { status('Use a name from 1 to 20 characters.', true); nameInput.focus(); return; }
        const previousInitials = draft.initials;
        const previousName = profile.displayName;
        draft.initials = initials || null;
        profile.displayName = displayName;
        if (!await save()) {
          draft.initials = previousInitials;
          profile.displayName = previousName;
        } else {
          try {
            await updateProfile({ displayName });
            window.dispatchEvent(new CustomEvent('account-session-change'));
          } catch (error) {
            profile.displayName = previousName;
            applyOwnLoadout({ avatar: { ...draft }, titleId: loadout.titleId, cardId: loadout.cardId, outlineId: loadout.outlineId }, previousName);
            status(error.code === 'INVALID_NAME' ? 'Use a name from 1 to 20 characters.' : 'Could not save your name.', true);
          }
        }
        redraw();
      });
    });
    bindHandle();
    panel.querySelector('.customize-migration-link')?.addEventListener('click', () => {
      kind = 'Seal'; showMigration = false;
      try { localStorage.setItem(migrationKey, '1'); } catch { /* storage unavailable */ }
      redraw();
    });
    if (showMigration) try { localStorage.setItem(migrationKey, '1'); } catch { /* storage unavailable */ }
    panel.querySelectorAll('.customize-kind-tabs button').forEach((button) => button.addEventListener('click', () => { kind = button.dataset.kind; handleNote = null; redraw(); }));
    panel.querySelectorAll('[data-identity]').forEach((button) => button.addEventListener('click', async () => {
      const id = button.dataset.identity;
      const field = kind === 'Seal' ? id.split(':')[0] : kind === 'Titles' ? 'titleId' : 'cardId';
      const prior = kind === 'Seal' ? draft[field] : loadout[field];
      const value = kind === 'Seal' ? id.split(':')[1] : id;
      if (kind === 'Seal') { draft[field] = value; if (field === 'disc') draft.discChosen = true; }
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
