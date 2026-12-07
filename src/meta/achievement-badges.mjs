// ---------------------------------------------------------------------------
// Achievement badge SVG language and modal view model, approved mockup
// (MOCKUP-ACHIEVEMENTS.html, Sean 2026-12-06): a category frame (consistency
// shield, precision wreath, breadth banner, seasonal striped seal) plus a
// two-tone glyph per achievement. No DOM here, so this module is plain,
// test-importable logic; src/meta/passport.js owns the rendering and modal
// wiring.
// ---------------------------------------------------------------------------

// perfect-itinerary and around-the-world are secret: the worker ships their
// real definitions like any other achievement, and this is a client-side
// presentation choice only (Sean, 2026-12-06 brief).
export const SECRET_ACHIEVEMENT_IDS = new Set(['perfect-itinerary', 'around-the-world']);

export function isSecretHidden(id, earned) {
  return SECRET_ACHIEVEMENT_IDS.has(id) && !earned;
}

// Icon per achievement id, carried over from the approved mockup. The two
// secret ids get an icon of their own for the earned state; while secret and
// unearned they render the blank silhouette instead (see secretBadgeSvg).
const ACHIEVEMENT_ICONS = {
  'first-departure': 'plane', 'return-ticket': 'ticket', 'one-week-abroad': 'calendar',
  'regular-route': 'plane', 'no-fixed-address': 'pin', 'seasoned-traveler': 'compass',
  postmarked: 'stamp', 'right-on-the-map': 'target', 'sharp-eye': 'eye',
  'five-star-landing': 'star', 'perfect-itinerary': 'compass', 'high-flyer': 'plane',
  'new-stamp': 'stamp', 'border-crosser': 'globe', worldly: 'globe',
  'continental-breakfast': 'sun', 'around-the-world': 'globe', 'frequent-flyer': 'plane',
  'plus-one': 'plus', 'travel-agent': 'people', 'tour-guide': 'people',
  'holiday-santa': 'hat', 'holiday-antlers': 'antlers',
  'thanksgiving-2026-leaf-cluster': 'leaf', 'thanksgiving-2026-harvest': 'leaf',
  'thanksgiving-2026-grateful-traveler': 'heart', 'christmas-2026-winter-post': 'snow',
  'christmas-2026-sleigh-captain': 'star',
};

export function achievementIconType(id) {
  return ACHIEVEMENT_ICONS[id] || 'star';
}

// Cream cutout tone matching the Passport's real paper (var(--mail-paper)'s
// first stop), not the mockup's standalone --paper token.
const CUTOUT = '#faf3e1';

const ICON_PATHS = {
  plane: '<path class="pp-ach-deep" d="M31 39 59 28 62 32 43 43 53 53 49 57 36 47 28 56 24 53 31 43 17 39 18 34z"/>',
  ticket: `<path class="pp-ach-deep" d="M19 29h40v8c-5 1-5 9 0 10v8H19v-8c5-1 5-9 0-10z"/><path fill="${CUTOUT}" d="M38 31h2v22h-2z"/>`,
  calendar: `<rect class="pp-ach-deep" x="22" y="24" width="32" height="30" rx="3"/><path fill="${CUTOUT}" d="M26 33h24v17H26z"/><path class="pp-ach-deep" d="M28 20h4v8h-4zm12 0h4v8h-4z"/>`,
  pin: '<path class="pp-ach-deep" d="M38 18c-9 0-15 7-15 15 0 11 15 25 15 25s15-14 15-25c0-8-6-15-15-15zm0 20a5 5 0 1 1 0-10 5 5 0 0 1 0 10z"/>',
  compass: `<circle class="pp-ach-deep" cx="38" cy="38" r="19"/><path fill="${CUTOUT}" d="m43 27-5 9-5-9 5-4zm-5 23 5-9 5 9-5 4z"/>`,
  stamp: `<path class="pp-ach-deep" d="M23 23h30v30H23z"/><path fill="${CUTOUT}" d="M29 29h18v18H29z"/><circle class="pp-ach-deep" cx="38" cy="38" r="5"/>`,
  target: `<circle class="pp-ach-deep" cx="38" cy="38" r="18"/><circle fill="${CUTOUT}" cx="38" cy="38" r="11"/><circle class="pp-ach-deep" cx="38" cy="38" r="4"/>`,
  eye: `<path class="pp-ach-deep" d="M16 38s9-13 22-13 22 13 22 13-9 13-22 13-22-13-22-13z"/><circle fill="${CUTOUT}" cx="38" cy="38" r="8"/><circle class="pp-ach-deep" cx="38" cy="38" r="4"/>`,
  star: '<path class="pp-ach-deep" d="m38 18 5 13 14 1-11 9 4 14-12-8-12 8 4-14-11-9 14-1z"/>',
  globe: `<circle class="pp-ach-deep" cx="38" cy="38" r="19"/><path fill="none" stroke="${CUTOUT}" stroke-width="3" d="M19 38h38M38 19c8 8 8 30 0 38m0-38c-8 8-8 30 0 38"/>`,
  sun: '<circle class="pp-ach-deep" cx="38" cy="38" r="10"/><path class="pp-ach-deep" d="M36 17h4v8h-4zm0 34h4v8h-4zm-21-15h8v4h-8zm38 0h8v4h-8zM22 22l3-3 6 6-3 3zm23 23 3-3 6 6-3 3zm6-23 3 3-6 6-3-3zm-29 29 3 3 6-6-3-3z"/>',
  plus: '<path class="pp-ach-deep" d="M35 20h6v15h15v6H41v15h-6V41H20v-6h15z"/>',
  people: '<circle class="pp-ach-deep" cx="31" cy="32" r="7"/><circle class="pp-ach-deep" cx="47" cy="34" r="6"/><path class="pp-ach-deep" d="M18 54c1-10 7-15 13-15s12 5 13 15zm20 0c1-8 5-12 10-12s9 4 10 12z"/>',
  hat: `<path class="pp-ach-deep" d="M20 48c5-13 13-21 28-25 1 9-2 16-9 23z"/><path fill="${CUTOUT}" d="M19 48h31v6H19z"/><circle fill="${CUTOUT}" cx="49" cy="22" r="4"/>`,
  antlers: '<path class="pp-ach-deep" d="M36 54V38c-10-2-12-9-11-17l4 1c-1 7 1 10 7 11v-7l-4-4 3-3 5 5v15c6-1 8-5 7-12l4-1c2 10-2 17-11 19v12z"/>',
  leaf: `<path class="pp-ach-deep" d="M20 48c1-19 14-28 35-27-1 20-13 31-31 31l10-12z"/><path fill="none" stroke="${CUTOUT}" stroke-width="3" d="m26 49 18-19"/>`,
  heart: '<path class="pp-ach-deep" d="M38 55S19 44 19 32c0-9 11-13 19-5 8-8 19-4 19 5 0 12-19 23-19 23z"/>',
  snow: '<path class="pp-ach-deep" d="M36 18h4v40h-4zm-18 18h40v4H18zm6-12 3-3 22 22-3 3zm22-3 3 3-22 22-3-3z"/>',
};

const FRAME_PATHS = {
  consistency: '<path class="pp-ach-fill" d="M14 14 62 14 58 52 38 65 18 52z"/>',
  precision: `<path class="pp-ach-fill" d="M38 8c19 0 29 12 29 30S55 68 38 68 9 56 9 38 19 8 38 8z"/><circle class="pp-ach-dot" cx="38" cy="38" r="23"/>`,
  breadth: '<path class="pp-ach-fill" d="M12 16h52v12l-7 8 7 8v16H12V44l7-8-7-8z"/>',
  seasonal: `<path class="pp-ach-fill" d="M38 8c15 0 27 12 27 27S53 65 38 65 11 53 11 38 23 8 38 8z"/><path fill="${CUTOUT}" d="M17 28h42v7H17zm0 13h42v7H17z"/>`,
};

// Blank silhouette for a secret, unearned badge (Sean, 2026-12-06): the
// mockup's exclamation mark reads like an alert icon, so this carries no
// glyph at all, just a plain double-ring shape.
function secretBadgeSvg() {
  return '<svg viewBox="0 0 76 76" aria-hidden="true"><circle class="pp-ach-fill" cx="38" cy="38" r="30"/><circle class="pp-ach-deep" cx="38" cy="38" r="15" opacity=".4"/></svg>';
}

// `earned` matters only for the two secret ids: secret-and-unearned gets the
// blank silhouette regardless of category; every other badge, and a secret
// badge once earned, uses its category frame and assigned icon. Earned vs.
// locked coloring itself comes from CSS (.pp-ach-medal / .locked).
export function achievementBadgeSvg(category, id, earned) {
  if (isSecretHidden(id, earned)) return secretBadgeSvg();
  const frame = FRAME_PATHS[category] || FRAME_PATHS.consistency;
  const icon = ICON_PATHS[achievementIconType(id)] || ICON_PATHS.star;
  return `<svg viewBox="0 0 76 76" aria-hidden="true">${frame}${icon}</svg>`;
}

// The modal's full content plan for one achievement, independent of DOM:
// src/meta/passport.js applies this to its modal elements and fills in the
// Unlocks chip text (rewardLabel needs the IDENTITY_CATALOG from sheet.js).
export function achievementModalViewModel(def, earned) {
  if (isSecretHidden(def.id, earned)) {
    return {
      secret: true,
      eyebrow: 'ACHIEVEMENT',
      name: 'Secret',
      showCondition: false,
      condition: '',
      showProgress: false,
      progressText: null,
      progressPercent: null,
      showUnlocks: false,
      showEarned: false,
      earnedAt: null,
      secretCopy: 'A hidden achievement. Keep playing to reveal it.',
    };
  }
  if (earned) {
    return {
      secret: false,
      eyebrow: 'ACHIEVEMENT EARNED',
      name: def.name,
      showCondition: true,
      condition: def.condition,
      showProgress: false,
      progressText: null,
      progressPercent: null,
      showUnlocks: Boolean(def.reward),
      showEarned: true,
      earnedAt: earned.earnedAt ?? null,
      secretCopy: null,
    };
  }
  const progress = def.progress;
  const showProgress = Boolean(progress && progress.target);
  return {
    secret: false,
    eyebrow: 'KEEP GOING',
    name: def.name,
    showCondition: true,
    condition: def.condition,
    showProgress,
    progressText: showProgress ? `${progress.current} of ${progress.target} ${progress.label}` : null,
    progressPercent: showProgress ? Math.min(100, (progress.current / progress.target) * 100) : null,
    showUnlocks: Boolean(def.reward),
    showEarned: false,
    earnedAt: null,
    secretCopy: null,
  };
}
