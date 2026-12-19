import { renderAvatar } from './avatar.js';
import { renderXpBar, unlockOverflow, unlocksBetween } from './progression-view.mjs';

const SEEN_KEY = 'woe-levelup-seen';
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function seenKeys() { try { return JSON.parse(sessionStorage.getItem(SEEN_KEY) || '[]'); } catch { return []; } }
function hasSeen(key) { return seenKeys().includes(key); }
function markSeen(key) { try { sessionStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seenKeys(), key])])); } catch { /* private browsing may deny storage */ } }
function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; }
function postmarkDate(date) { const value = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(`${date}T12:00:00`) : new Date(date || Date.now()); return `${value.getDate()} ${months[value.getMonth()]} ${value.getFullYear()}`; }
function ticket(unlock) {
  const node = el('div', 'level-up-ticket');
  if (unlock.overflow) {
    node.append(el('b', 'level-up-ticket-kicker', `+${unlock.overflow} more`), el('span', 'level-up-ticket-name', 'See them all in Customize'));
  } else {
    node.append(el('b', 'level-up-ticket-kicker', 'Unlocked'), el('span', 'level-up-ticket-name', unlock.text), el('small', 'level-up-ticket-detail', unlock.detail));
  }
  return node;
}

export function showLevelUp({ award, profile, mode, date, host, returnFocus }) {
  if (!award || !(award.levelAfter > award.levelBefore) || !host) return null;
  const key = `${mode}:${date}:${award.levelAfter}`;
  if (hasSeen(key)) return null;
  markSeen(key);

  const overlay = el('section', 'level-up-overlay');
  const scrim = el('button', 'level-up-scrim'); scrim.type = 'button'; scrim.setAttribute('aria-label', 'Back to results');
  const card = el('article', 'level-up-card'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', 'level-up-title');
  const close = el('button', 'icon-close level-up-close'); close.type = 'button'; close.setAttribute('aria-label', 'Close'); close.textContent = '×';
  const eyebrow = el('div', 'level-up-eyebrow', award.levelAfter - award.levelBefore > 1 ? `${award.levelAfter - award.levelBefore} levels up` : 'Level up');
  const stamp = el('div', 'level-up-stamp');
  const ring = el('div', 'level-up-postmark');
  ring.innerHTML = `<svg viewBox="0 0 140 140" aria-hidden="true"><defs><path id="level-up-ring" d="M70,70 m-58,0 a58,58 0 1,1 116,0 a58,58 0 1,1 -116,0"/></defs><circle cx="70" cy="70" r="67" class="level-up-ring-outer"/><circle cx="70" cy="70" r="47" class="level-up-ring-inner"/><text><textPath href="#level-up-ring">LEVEL ${award.levelAfter} · ${postmarkDate(date)} · WHERE ON EARTH · </textPath></text></svg>`;
  const seal = el('div', 'level-up-seal'); seal.append(renderAvatar(profile.loadout?.avatar, 82, { name: profile.displayName, level: award.levelAfter }));
  stamp.append(ring, seal);
  const title = el('h2', 'level-up-title'); title.id = 'level-up-title'; title.append(el('span', 'level-up-title-word', 'Level '));
  const roll = el('span', 'level-up-roll'); const track = el('span', 'level-up-roll-track');
  const steps = award.levelAfter - award.levelBefore <= 4 ? Array.from({ length: award.levelAfter - award.levelBefore + 1 }, (_, i) => award.levelBefore + i) : [award.levelBefore, award.levelAfter];
  track.style?.setProperty?.('--lu-steps', steps.length);
  steps.forEach((level) => track.append(el('span', '', String(level)))); roll.append(track); title.append(roll);
  const subline = el('p', 'level-up-subline', `+${award.total} XP today`);
  const unlocks = unlocksBetween(award.levelBefore, award.levelAfter);
  const tickets = unlocks.length ? el('div', 'level-up-tickets') : null;
  unlockOverflow(unlocks).forEach((unlock) => tickets?.append(ticket(unlock)));
  const progress = el('div', 'level-up-progress'); progress.innerHTML = renderXpBar(profile, { seal: false });
  const dismiss = el('button', 'primary primary--gold level-up-dismiss', 'Back to results'); dismiss.type = 'button';
  card.append(close, eyebrow, stamp, title, subline); if (tickets) card.append(tickets); card.append(progress, dismiss);
  overlay.append(scrim, card); host.append(overlay);
  let leaving = false;
  const finish = () => { if (leaving) return; leaving = true; overlay.className = 'level-up-overlay is-leaving'; window.removeEventListener?.('keydown', onKey); setTimeout(() => { overlay.remove(); returnFocus?.focus?.(); }, 140); };
  const skip = () => { if (!leaving) card.className = 'level-up-card is-skip'; };
  const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault?.(); finish(); } };
  scrim.addEventListener('click', finish); close.addEventListener('click', finish); dismiss.addEventListener('click', finish); card.addEventListener('click', skip); window.addEventListener?.('keydown', onKey);
  setTimeout(() => dismiss.focus?.(), 0);
  return overlay;
}
