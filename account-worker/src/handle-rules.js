// Pure handle and display-name rules. No D1, no I/O: the claim, assign and
// backfill code all build on these, and the client mirrors only the regex for
// instant feedback (the server result is the one that counts).
import { displayNameBlocked, handleKeyBlocked } from './reserved-handles.js';

export const HANDLE_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
export const HANDLE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
export const HANDLE_HOLD_MS = 30 * 24 * 60 * 60 * 1000;
export const DISPLAY_NAME_MAX = 20;

// Trim, drop one leading @, ASCII lowercase. Anything that is not a string
// canonicalizes to the empty string (which then fails validation).
export function canonicalizeHandle(input) {
  if (typeof input !== 'string') return '';
  let value = input.trim();
  if (value.startsWith('@')) value = value.slice(1);
  return value.replace(/[A-Z]/g, (char) => char.toLowerCase());
}

// The collision key: no underscores, 0 as o, 1 as l. Uniqueness and lookup
// both use it, so sean, se_an and s_e_a_n are one name.
export function handleKey(handle) {
  return handle.replace(/_/g, '').replace(/0/g, 'o').replace(/1/g, 'l');
}

// Returns { ok: true } or { ok: false, reason } where reason is one of
// chars, length, start_letter, underscore. The reasons map to the exact
// "what is wrong" copy the client shows.
export function validateHandle(handle) {
  if (typeof handle !== 'string' || /[^a-z0-9_]/.test(handle)) return { ok: false, reason: 'chars' };
  if (handle.length < HANDLE_MIN || handle.length > HANDLE_MAX) return { ok: false, reason: 'length' };
  if (!/^[a-z]/.test(handle)) return { ok: false, reason: 'start_letter' };
  if (/__/.test(handle) || handle.endsWith('_')) return { ok: false, reason: 'underscore' };
  if (handleKey(handle).length < HANDLE_MIN) return { ok: false, reason: 'length' };
  return { ok: HANDLE_PATTERN.test(handle) };
}

// A handle a player (or the server) may claim: valid shape, and its key is
// neither reserved nor barred.
export function claimableHandle(handle) {
  return validateHandle(handle).ok && !handleKeyBlocked(handleKey(handle));
}

// NFKD, drop combining marks, lowercase, keep [a-z0-9_] only (whitespace, -
// and . vanish), cut to 20. Returns '' when nothing usable is left.
export function deriveBase(displayName) {
  if (typeof displayName !== 'string') return '';
  let base = displayName.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9_]/g, '').replace(/_+/g, '_').slice(0, HANDLE_MAX);
  base = base.replace(/^_+|_+$/g, '');
  return base;
}

function suffixed(base, suffix) {
  const room = HANDLE_MAX - suffix.length;
  return `${base.slice(0, room).replace(/_+$/, '')}${suffix}`;
}

const defaultRandom = (limit) => {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] % limit;
};

const digits = (count, random) => Array.from({ length: count }, () => String(random(10))).join('');

// The ordered attempts for an auto-assign: the derived handle, then 2 to 9,
// then three random 4-digit suffixes, then generated player handles. Names
// that derive to nothing usable (no ASCII, too short, no leading letter) or
// to a reserved word skip straight to the generated player handles. Every
// entry is claimable by shape and list, so callers only race on the index.
export function handleCandidates(displayName, random = defaultRandom) {
  const base = deriveBase(displayName);
  const out = [];
  // A base that is itself reserved or barred (admin, root, test) skips the
  // suffix tries too: root2 would still read as official.
  if (base.length >= HANDLE_MIN && /^[a-z]/.test(base) && claimableHandle(base)) {
    out.push(base);
    for (let n = 2; n <= 9; n += 1) out.push(suffixed(base, String(n)));
    for (let n = 0; n < 3; n += 1) out.push(suffixed(base, digits(4, random)));
  }
  for (let n = 0; n < 4; n += 1) out.push(`player${digits(6, random)}`);
  const seen = new Set();
  return out.filter((handle) => {
    if (seen.has(handleKey(handle)) || !claimableHandle(handle)) return false;
    seen.add(handleKey(handle));
    return true;
  });
}

// Suggestions after a rejected handle: the typed handle plus 2 to 3 digits,
// and (when the display name has a second word) the handle plus that word's
// first letter. The caller checks each one is free at that moment.
export function suggestionCandidates(typedHandle, displayName, random = defaultRandom) {
  const base = deriveBase(typedHandle) || deriveBase(displayName);
  if (base.length < HANDLE_MIN || !/^[a-z]/.test(base)) return [];
  const out = [];
  const second = String(displayName || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/\s+/).filter(Boolean)[1]?.match(/[a-z]/)?.[0];
  if (second) out.push(suffixed(base, second));
  out.push(suffixed(base, digits(2, random)), suffixed(base, digits(3, random)), suffixed(base, digits(2, random)));
  const seen = new Set();
  return out.filter((handle) => {
    if (seen.has(handleKey(handle)) || !claimableHandle(handle)) return false;
    seen.add(handleKey(handle));
    return true;
  });
}

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

export function graphemeCount(value) {
  if (!segmenter) return [...value].length;
  let count = 0;
  for (const part of segmenter.segment(value)) { void part; count += 1; }
  return count;
}

// Display names are free text: NFC, collapse whitespace runs to one space,
// strip control and format characters (zero-width joiners and spaces, the
// bidi overrides), trim, then 1 to 20 graphemes counted here, not in UTF-16
// units. Returns the clean name, or null when the input cannot be one.
export function sanitizeDisplayName(value) {
  if (typeof value !== 'string') return null;
  const clean = value.normalize('NFC').replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/gu, ' ').trim();
  const count = graphemeCount(clean);
  if (count < 1 || count > DISPLAY_NAME_MAX) return null;
  return clean;
}

// The one check the profile write uses: sanitized, and not a name that reads
// as the game or its staff, and not profanity.
export function acceptableDisplayName(value) {
  const clean = sanitizeDisplayName(value);
  return clean && !displayNameBlocked(clean) ? clean : null;
}
