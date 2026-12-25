// Reserved and barred names, in one module. Handle checks run against the
// folded handle key (see handleKey in handle-rules.js), so every entry is
// written in key form: lowercase, no underscores, 0 as o, 1 as l. Changing a
// list is a code review and a deploy; list changes never rename anyone.
//
// Reserved words are exact-match on the key. Barred words are contains-match
// on the key. A taken, reserved, barred or held handle all answer the player
// with the same "not available", so the lists cannot be probed.

const fold = (word) => word.replace(/_/g, '').replace(/0/g, 'o').replace(/1/g, 'l');

export const RESERVED_HANDLE_KEYS = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'help', 'staff', 'mod', 'moderator',
  'official', 'team', 'dev', 'security', 'billing', 'null', 'undefined', 'none', 'anonymous',
  'deleted', 'unknown', 'me', 'you', 'everyone', 'friend', 'friends', 'player', 'test',
  'woe', 'traveler', 'traveller', 'guest',
  // Route words the client and worker already use.
  'settings', 'login', 'logout', 'signin', 'signup', 'invite', 'accounts', 'account', 'passport',
  'daily', 'sketch', 'customize', 'profile', 'home', 'about', 'privacy', 'terms', 'api', 'www',
  'handle', 'search', 'pvp', 'group', 'versus',
].map(fold));

export const BARRED_HANDLE_SUBSTRINGS = [
  'whereonearth', 'whereon', 'admin', 'staff', 'official', 'moderator', 'support',
].map(fold);

// A short curated list, contains-matched on the handle key and word-matched
// on the folded display name. Edge cases will get through; no external service.
export const PROFANITY = [
  'fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'retard', 'whore', 'rapist',
];

const PROFANITY_KEYS = PROFANITY.map(fold);

export function isReservedHandleKey(key) {
  return RESERVED_HANDLE_KEYS.has(key);
}

export function isBarredHandleKey(key) {
  return BARRED_HANDLE_SUBSTRINGS.some((word) => key.includes(word))
    || PROFANITY_KEYS.some((word) => key.includes(word));
}

// True for any key a player may not claim.
export function handleKeyBlocked(key) {
  return isReservedHandleKey(key) || isBarredHandleKey(key);
}

// Display names are free text, so they are only checked for two things: the
// words that would make a name read as the game or its staff, and profanity.
const DISPLAY_NAME_RESERVED = new Set(['admin', 'staff', 'official', 'support', 'moderator', 'whereonearth']);

export function foldDisplayName(name) {
  return String(name).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

export function displayNameBlocked(name) {
  const folded = foldDisplayName(name).trim().replace(/\s+/g, ' ');
  if (DISPLAY_NAME_RESERVED.has(folded) || DISPLAY_NAME_RESERVED.has(folded.replace(/[\s\p{P}]/gu, ''))) return true;
  const words = folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.some((word) => PROFANITY.includes(word));
}
