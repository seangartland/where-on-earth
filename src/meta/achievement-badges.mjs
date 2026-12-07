// Passport achievement seals and modal view model. The seal renderer is
// deliberately generic: achievement data supplies its category, monogram,
// and optional ladder tier.

export const SECRET_ACHIEVEMENT_IDS = new Set(['perfect-itinerary', 'around-the-world']);

export function isSecretHidden(id, earned) {
  return SECRET_ACHIEVEMENT_IDS.has(id) && !earned;
}

const CATEGORY_STAMPS = {
  consistency: 'ROUTE', precision: 'MARK', breadth: 'ENTRY', seasonal: 'DATE',
};

// This renderer has no achievement identity. New seals are data only:
// category, approved monogram, optional tier value, earned state, and secret
// state. CSS owns the category ink and ring treatment.
export function achievementBadgeSvg(category, monogram, tierValue, earned, secret) {
  const stamp = CATEGORY_STAMPS[category] || CATEGORY_STAMPS.consistency;
  const mark = secret ? '' : `<text class="pp-ach-monogram" x="38" y="44" text-anchor="middle">${String(monogram || '').slice(0, 2)}</text>`;
  const tier = secret || tierValue == null ? '' : `<g class="pp-ach-tier"><circle cx="59" cy="58" r="11"/><text x="59" y="61" text-anchor="middle">${String(tierValue)}</text></g>`;
  return `<svg class="pp-ach-seal pp-ach-seal-${category} pp-ach-seal-${earned ? 'earned' : 'locked'}" viewBox="0 0 76 76" aria-hidden="true"><circle class="pp-ach-seal-outer" cx="38" cy="38" r="32"/><circle class="pp-ach-seal-middle" cx="38" cy="38" r="26"/><circle class="pp-ach-seal-inner" cx="38" cy="38" r="20"/><text class="pp-ach-stampword" x="38" y="16" text-anchor="middle">${stamp}</text>${mark}${tier}</svg>`;
}

export function achievementModalViewModel(def, earned) {
  if (isSecretHidden(def.id, earned)) {
    return { secret: true, eyebrow: 'ACHIEVEMENT', name: 'Secret', showCondition: false, condition: '', showProgress: false, progressText: null, progressPercent: null, showUnlocks: false, showEarned: false, earnedAt: null, secretCopy: 'A hidden achievement. Keep playing to reveal it.' };
  }
  if (earned) {
    return { secret: false, eyebrow: 'ACHIEVEMENT EARNED', name: def.name, showCondition: true, condition: def.condition, showProgress: false, progressText: null, progressPercent: null, showUnlocks: Boolean(def.reward), showEarned: true, earnedAt: earned.earnedAt ?? null, secretCopy: null };
  }
  const progress = def.progress;
  const showProgress = Boolean(progress && progress.target);
  return { secret: false, eyebrow: 'KEEP GOING', name: def.name, showCondition: true, condition: def.condition, showProgress, progressText: showProgress ? `${progress.current} of ${progress.target} ${progress.label}` : null, progressPercent: showProgress ? Math.min(100, (progress.current / progress.target) * 100) : null, showUnlocks: Boolean(def.reward), showEarned: false, earnedAt: null, secretCopy: null };
}
