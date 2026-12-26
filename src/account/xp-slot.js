// The results XP slot (Pin's toggle), shared by the Sketch results sheet.
// Pin's own copy lives in modes/daily-game.js and is not touched by the Sketch
// build; this one is the same markup and the same paint behaviour with the
// card passed in instead of read from Pin's game elements. The slot has its
// final size from the first paint: the answer changes its text, never its box.
import { renderXpBar } from './progression-view.mjs';
import { bannerId } from './banners.js';

export function xpSlotMarkup(profile, award) {
  const rows = award ? [['Daily completed', award.base], ['Score bonus', award.score], ['Postcards earned', award.postcards], ['Bullseyes', award.bullseyes]].filter(([, amount], index) => index === 0 || amount) : [];
  const bar = profile
    ? renderXpBar(profile, { awarded: award, compact: true, seal: false })
    : '<div class="xp-bar xp-bar-compact"><div class="xp-bar-copy"><div class="xp-bar-track"><i class="xp-bar-fill" style="width:0%"></i></div></div></div>';
  const next = profile ? `Level ${profile.level} · ${profile.xpToNext} to Level ${profile.level + 1}` : '';
  return `<button type="button" class="xp-award-toggle${profile ? '' : ' is-ghost'}" data-award="${award ? 1 : 0}" aria-expanded="false" aria-label="${award ? 'Show XP award details' : 'XP award'}"${award ? '' : ' aria-disabled="true"'}><strong>${award ? `+${award.total} XP` : ''}</strong>${bar}<span class="xp-award-next">${next}</span><span class="xp-award-chevron" aria-hidden="true">⌄</span></button><div class="xp-award-breakdown" hidden>${rows.map(([label, amount]) => `<span>${label}<b>+${amount}</b></span>`).join('')}</div>`;
}

export function paintXpSlot(line, profile, award, card = null) {
  const wasExpanded = line.querySelector('.xp-award-toggle')?.getAttribute('aria-expanded') === 'true';
  line.className = 'traveler-xp xp-award';
  line.innerHTML = xpSlotMarkup(profile, award);
  if (!line.dataset.wired) {
    line.dataset.wired = '1';
    line.addEventListener('click', (event) => {
      const toggle = event.target.closest?.('.xp-award-toggle');
      if (!toggle || toggle.dataset.award !== '1') return;
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', `${expanded ? 'Hide' : 'Show'} XP award details`);
      toggle.classList.toggle('is-expanded', expanded);
      line.querySelector('.xp-award-breakdown').hidden = !expanded;
    });
  }
  if (wasExpanded && award) {
    const toggle = line.querySelector('.xp-award-toggle');
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-label', 'Hide XP award details');
    toggle.classList.add('is-expanded');
    line.querySelector('.xp-award-breakdown').hidden = false;
  }
  if (profile && card) card.dataset.callingCard = bannerId(profile.loadout?.cardId);
  return line.querySelector('.xp-award-toggle');
}
