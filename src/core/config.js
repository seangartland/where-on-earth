// ---------------------------------------------------------------------------
// Constants shared across the app (refactor Phase 5): globe view and input
// tuning, storage keys, round weights, and the accuracy tiers that drive the
// flyover and postcard earning. Moved out of main.js unchanged.
// ---------------------------------------------------------------------------
export const DEG = Math.PI / 180;
export const FOV = 36;
export const ATMO_RADIUS = 1.17;
// Player zoom floor: ~79 km above the surface, ~0.07 km per css px on a
// 390 px phone. Deepened from 1.12 (Sean, 2026-10-23) so players can push in
// closer than the z8 tiles natively resolve; the z10-z14 pin layer will make
// this range sharp when it lands.
export const MIN_DIST = 1.03;
// Scripted cameras (bullseye snap, flight, reveal framing) keep the closest
// framing they were tuned at; only the player's own zoom goes deeper.
export const SCENE_MIN_DIST = 1.32;
// When a round has friend pins on the globe, the camera never frames tighter
// than this, so a very close guess still leaves the neighbourhood (and the
// friends) in view. Framing that already sits further out is left alone.
export const FRIEND_MIN_DIST = 2.1;
export const PITCH_LIMIT = 75 * DEG; // look down at the poles, never flip north-down
export const FRICTION = 2.1; // velocity decay per second (exponential)
export const MAX_SPIN = 7; // rad/s
export const TAP_MAX_MS = 350;
export const GUESS_TAP_MAX_MS = 700; // a careful placement tap may linger longer than a review tap
export const LOCK_ARM_MS = 350; // the Lock in button ignores taps this soon after it appears
export const TAP_MAX_MOVE = 8; // css px
export const AUTO_SPIN = 0.045; // rad/s idle drift

// Storage keys. Names and saved-data shapes are a contract with players' phones.
export const STORAGE_VERSION = 1;
export const GAME_KEY = 'where-on-earth-v1';
export const STREAK_KEY = 'where-on-earth-streak-v1';
export const HISTORY_KEY = 'where-on-earth-history-v1';
export const PASSPORT_KEY = 'where-on-earth-passport-v1';
export const MUTE_KEY = 'where-on-earth-muted';
export const EXPEDITION_KEY = 'where-on-earth-expedition-v1';
export const REVEAL_VIEW_KEY = 'where-on-earth-reveal-view';
export const RECAP_FRIEND_PINS_KEY = 'where-on-earth-recap-friend-pins';
export const POSTCARD_ANIM_KEY = 'where-on-earth-postcard-anim';
export const PACK_PLACEMENT_KEY = 'where-on-earth-pack-placement';
export const FILING_ANIM_KEY = 'where-on-earth-filing-anim';
export const WEEKLY_KEY = 'where-on-earth-weekly-v1';
export const ACCOUNT_KEY = 'where-on-earth-account-v1';
export const SYNC_QUEUE_KEY = 'where-on-earth-sync-queue-v1';
export const ACCOUNT_OFFER_KEY = 'where-on-earth-account-offer';
export const PREMERGE_KEY = 'where-on-earth-premerge-v1';
export const PACK_KEY = 'where-on-earth-pack-v1';
export const FRIEND_QUEUE_KEY = 'where-on-earth-friend-queue-v1';
export const PWA_SIGNIN_PROMPT_SEEN_KEY = 'where-on-earth-pwa-signin-prompt-seen';
export const VERSIONED_KEYS = new Set([GAME_KEY, STREAK_KEY, HISTORY_KEY, PASSPORT_KEY, MUTE_KEY, EXPEDITION_KEY, WEEKLY_KEY, ACCOUNT_KEY, PACK_KEY]);

export const ACCOUNTS_ENABLED = new URLSearchParams(location.search).get('accounts') !== '0';

// Expeditions are hidden from the home screen until the mode gets its
// cleanup pass (Sean, 2026-11-08). Flip to false to bring the entry back;
// all state and progress code stays live underneath.
export const EXPEDITIONS_HIDDEN = true;
export const ACCOUNT_API = 'https://api.where-on.earth';

// The weekly metric job owns this value. Pin remains the launch default until
// it has enough completed-session data to promote Sketch.
export const DAILY_HUB_FLAGSHIP = 'pin';

// ?reset=daily (main.js drops today's saved game and strips the query; the
// boot fetches then skip the HTTP cache).
export const RESET_DAILY = new URLSearchParams(location.search).get('reset') === 'daily';

// Phase 1 is deliberately Passport-only. This query flag makes the small
// approved extent set visible without changing pools or earning routes.
export const EXTENT_POSTCARDS_ENABLED = new URLSearchParams(location.search).get('extent-postcards') === '1';

// Flyover accuracy tiers. The award follows the number the player sees: the
// reveal displays Math.round(km) (src/game/round.js), so flyoverTier
// classifies on that same rounded value, not the exact distance.
export const PINPOINT_KM = 5;
export const BULLSEYE_KM = 25;
export const NEAR_KM = 150;
export const BLOWOUT_KM = 8000;

export function flyoverTier(km) {
  const shown = Math.round(km);
  if (shown <= PINPOINT_KM) return 'pinpoint';
  if (shown <= BULLSEYE_KM) return 'bullseye';
  if (shown <= NEAR_KM) return 'near';
  if (km > BLOWOUT_KM) return 'blowout';
  return 'normal';
}

// Passport earn tiers, stored per location as meta.e.
export const EARN_NEAR = 1; // < NEAR_KM: full-colour postcard
export const EARN_BULLSEYE = 2; // < BULLSEYE_KM: gold Bullseye badge
export const EARN_PINPOINT = 3; // < PINPOINT_KM: gold Pinpoint badge
export const EARN_NAMES = ['seen', 'near', 'bullseye', 'pinpoint'];
