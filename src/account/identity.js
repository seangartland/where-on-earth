// Shared identity presentation. The player's identity card, the friend list
// row, and the stat grid are defined here once so the Passport, the friend
// profile detail, and the customizer cannot drift apart. Context-specific
// density is a caller class; the seal, banner, title, and level presentation
// are always this module's.
import { avatarName, renderAvatar, SEAL_DISCS } from './avatar.js';
import { bannerId } from './banners.js';
import { createFriendPinToggle } from './friend-pin.js';
import { escapeHtml } from '../core/html.js';

export const IDENTITY_CATALOG = {
  Seal: {
    // Every disc in the shared palette (seal-palette.js), all available.
    Disc: Object.keys(SEAL_DISCS).map((disc) => [`disc:${disc}`, `${disc[0].toUpperCase()}${disc.slice(1)} disc`, 'Available now']),
    Motif: [['motif:globe', 'Globe motif', 'Available now'], ['motif:plane', 'Plane motif', 'Earn Frequent Flyer'], ['motif:compass', 'Compass motif', 'Earn Border Crosser'], ['motif:camera', 'Camera motif', 'Earn Postmarked'], ['motif:mountain', 'Mountain motif', 'Earn Around the World'], ['motif:star', 'Star motif', 'Earn New Stamp']],
    Ring: [['ring:level', 'Level ring', 'Available now'], ['ring:bronze', 'Bronze ring', 'Available now'], ['ring:silver', 'Silver ring', 'Reach Level 5'], ['ring:gold', 'Gold ring', 'Reach Level 10']],
    Topper: [['topper:none', 'No topper', 'Available now'], ['topper:santa-hat', 'Santa hat', 'Complete a Holiday Daily'], ['topper:antlers', 'Antlers', 'Complete a Holiday Daily']],
  },
  Titles: [['traveler', 'Traveler', 'Available now'], ['window-seat', 'Window Seat', 'Choose at Level 2; both at Level 5'], ['aisle-seat', 'Aisle Seat', 'Choose at Level 2; both at Level 5'], ['day-tripper', 'Day Tripper', 'Earn First Departure'], ['weekender', 'Weekender', 'Earn One Week Abroad'], ['globetrotter', 'Globetrotter', 'Earn No Fixed Address'], ['postmarked', 'Postmarked', 'Earn Postmarked'], ['sharp-eye', 'Sharp Eye', 'Earn Sharp Eye'], ['dead-reckoner', 'Dead Reckoner', 'Earn Perfect Itinerary'], ['border-crosser', 'Border Crosser', 'Earn Border Crosser'], ['early-explorer', 'Early Explorer', 'Earn Continental Breakfast'], ['frequent-flyer', 'Frequent Flyer', 'Earn Frequent Flyer'], ['grateful-traveler', 'Grateful Traveler', 'Earn Thanksgiving 2026'], ['sleigh-captain', 'Sleigh Captain', 'Earn Christmas 2026']],
  Banners: [['true-navy', 'True Navy', 'Available now'], ['open-field', 'Open Field', 'Available now'], ['low-tide', 'Low Tide', 'Available now'], ['return-ticket', 'Return Ticket', 'Earn Return Ticket'], ['regular-route', 'Regular Route', 'Earn Regular Route'], ['seasoned-traveler', 'Seasoned Traveler', 'Earn Seasoned Traveler'], ['right-on-the-map', 'Right on the Map', 'Earn Right on the Map'], ['five-star-landing', 'Five-Star Landing', 'Earn Five-Star Landing'], ['high-flyer', 'High-Flyer', 'Earn High-Flyer'], ['worldly', 'Worldly', 'Earn Worldly'], ['around-the-world', 'Around the World', 'Earn Around the World'], ['harvest', 'Harvest', 'Earn Thanksgiving 2026'], ['winter-post', 'Winter Post', 'Earn Christmas 2026']],
};

export function identityName(type, id) {
  return IDENTITY_CATALOG[type]?.find(([itemId]) => itemId === id)?.[1] || avatarName(id);
}

export function titleNameFor(loadout) {
  return identityName('Titles', loadout?.titleId || 'traveler');
}

export function statRows(stats = {}) {
  return [['Dailies played', stats.dailies], ['Average Daily score', stats.averageScore], ['Best Daily score', stats.bestScore], ['Bullseyes', stats.bullseyes], ['Postcards', stats.postcards], ['Best streak', stats.bestStreak], ['Countries visited', stats.countries]];
}

export function statGridHtml(stats) {
  return statRows(stats).map(([label, value]) => `<div><strong>${Number(value || 0).toLocaleString()}</strong><span>${label}</span></div>`).join('');
}

// One identity card definition; callers choose the context class and label
// classes, never a second copy of the seal/banner/title/level structure.
export function identityCardHtml(profile, { className = '', nameClass = 'identity-card-name', titleClass = 'identity-card-title', customize = false } = {}) {
  return `<div class="traveler-card${className ? ` ${className}` : ''}" data-card="${escapeHtml(bannerId(profile.loadout?.cardId))}"><div class="traveler-avatar"></div><div class="traveler-identity"><p class="traveler-level">LEVEL ${Number(profile.level) || 1}</p><h2 class="${nameClass}"></h2><p class="traveler-title ${titleClass}"></p></div>${customize ? '<button class="account-customize" type="button">Customize</button>' : ''}</div>`;
}

export function mountIdentityCard(card, profile, { avatarSize = 80 } = {}) {
  if (!card || !profile) return;
  card.dataset.card = bannerId(profile.loadout?.cardId);
  const level = card.querySelector('.traveler-level');
  if (level) level.textContent = `LEVEL ${Number(profile.level) || 1}`;
  const name = card.querySelector('h2');
  if (name) name.textContent = profile.displayName || '';
  const title = card.querySelector('.traveler-title');
  if (title) title.textContent = titleNameFor(profile.loadout);
  const avatar = card.querySelector('.traveler-avatar');
  if (avatar) avatar.replaceChildren(renderAvatar(profile.loadout?.avatar, avatarSize, { name: profile.displayName, level: profile.level }));
}

// One friend row definition, used by the Passport Friends list (the sole
// browse/manage list) wherever the row legitimately appears. The banner holds
// two sibling buttons: the row itself, and the in-row pin slot (filled only
// when the page has more than 5 friends).
export function friendRowHtml(friend) {
  return `<li class="friend-page-item" data-friend-id="${escapeHtml(friend.friendId)}"><div class="friend-page-row traveler-card" data-card="${escapeHtml(bannerId(friend.loadout?.cardId))}"><button class="friend-page-open" type="button"><span class="friend-page-seal"></span><span class="traveler-identity"><strong class="pp-friend-name"></strong><span class="pp-friend-title"></span></span><b>Level ${Number(friend.level) || 1}</b></button><span class="friend-pin-slot"></span></div></li>`;
}

export function mountFriendRow(item, friend, { onOpen } = {}) {
  const row = item?.querySelector('.friend-page-row');
  if (!row || !friend) return;
  row.querySelector('.friend-page-seal')?.append(renderAvatar(friend.loadout?.avatar, 42, { compact: true, name: friend.displayName, level: friend.level }));
  const name = row.querySelector('.pp-friend-name');
  if (name) name.textContent = friend.displayName || '';
  const title = row.querySelector('.pp-friend-title');
  if (title) title.textContent = titleNameFor(friend.loadout);
  const open = row.querySelector('.friend-page-open');
  if (onOpen && open) open.addEventListener('click', () => onOpen(friend.friendId, open));
  // Same toggle as the Sketch sheet's rows, mounted only when signed in and
  // only where the page shows pin UI (more than 5 friends).
  if (!item.closest('[data-pin-ui="on"]')) return;
  const pin = createFriendPinToggle(friend.friendId);
  if (pin) item.querySelector('.friend-pin-slot')?.append(pin);
}
