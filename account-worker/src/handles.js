// Handle claims on D1. handle_claims is the authority: one row per folded key,
// either active (the owner's current handle) or held (a released handle only
// its previous owner may reclaim until expires_at). The primary key on the key
// settles every race inside D1. profiles carries handle, handle_key and
// handle_changed_at for reads; a rename swaps the claims atomically in one
// batch, so a released name is never unprotected.
import {
  HANDLE_COOLDOWN_MS, HANDLE_HOLD_MS, canonicalizeHandle, claimableHandle, handleCandidates,
  handleKey, suggestionCandidates, validateHandle,
} from './handle-rules.js';
import { handleKeyBlocked } from './reserved-handles.js';

const isConstraintError = (error) => /UNIQUE|constraint/i.test(String(error?.message || error));

const INSERT_CLAIM = `INSERT INTO handle_claims (handle_key, account_id, kind, expires_at, created_at)`;

export function nextHandleChange(changedAt) {
  const at = Number(changedAt);
  return Number.isFinite(at) && at > 0 ? at + HANDLE_COOLDOWN_MS : null;
}

// Whether a key can be claimed by this account right now: no other account's
// active claim, and no other account's unexpired hold.
async function keyFree(env, key, accountId, now) {
  const row = await env.DB.prepare(`SELECT 1 AS taken FROM handle_claims
    WHERE handle_key = ? AND account_id != ? AND (kind = 'active' OR expires_at > ?)`)
    .bind(key, accountId, now).first();
  return !row;
}

// Up to 3 server-checked free suggestions for a rejected handle.
export async function suggestHandles(env, accountId, typed, displayName, now = Date.now()) {
  const out = [];
  for (const handle of suggestionCandidates(canonicalizeHandle(typed), displayName)) {
    if (out.length >= 3) break;
    if (await keyFree(env, handleKey(handle), accountId, now)) out.push(handle);
  }
  return out;
}

async function readHandleRow(env, accountId) {
  return env.DB.prepare('SELECT handle, handle_key, handle_changed_at FROM profiles WHERE account_id = ?')
    .bind(accountId).first();
}

// Sets (or changes) the account's handle. Returns { ok: true, handle,
// handleChangedAt } or { ok: false, status, body } ready to send. Callers make
// sure the profile row exists first.
export async function claimHandle(env, accountId, input, displayName = null, now = Date.now()) {
  const handle = canonicalizeHandle(input);
  const valid = validateHandle(handle);
  if (!valid.ok) return { ok: false, status: 400, body: { code: 'INVALID_HANDLE', reason: valid.reason || 'chars' } };
  const key = handleKey(handle);
  const current = await readHandleRow(env, accountId);
  if (!current) return { ok: false, status: 404, body: { code: 'NOT_FOUND' } };
  const unavailable = async () => ({
    ok: false, status: 409,
    body: { code: 'handle_unavailable', suggestions: await suggestHandles(env, accountId, handle, displayName, now) },
  });
  if (handleKeyBlocked(key)) return unavailable();
  // Same key as the current handle (se_an for sean): only the spelling changes.
  // The claim is already ours, so no swap and no cooldown is spent.
  if (current.handle_key === key) {
    await env.DB.prepare('UPDATE profiles SET handle = ?, updated_at = ? WHERE account_id = ? AND handle_key = ?')
      .bind(handle, now, accountId, key).run();
    return { ok: true, handle, handleChangedAt: current.handle_changed_at ?? null };
  }
  const cooldownEnds = nextHandleChange(current.handle_changed_at);
  if (cooldownEnds && cooldownEnds > now) {
    return { ok: false, status: 429, body: { code: 'handle_cooldown', availableAt: cooldownEnds } };
  }
  const oldKey = current.handle_key || null;
  const statements = [
    // Clears expired holds, and this account's own hold on the key (a reclaim).
    env.DB.prepare(`DELETE FROM handle_claims WHERE kind = 'held'
      AND (expires_at <= ? OR (handle_key = ? AND account_id = ?))`).bind(now, key, accountId),
    env.DB.prepare(`UPDATE profiles SET handle = ?, handle_key = ?, handle_changed_at = ?, updated_at = ?
      WHERE account_id = ? AND handle_key IS ? AND (handle_changed_at IS NULL OR handle_changed_at <= ?)`)
      .bind(handle, key, now, now, accountId, oldKey, now - HANDLE_COOLDOWN_MS),
    // A key someone else owns or holds fails the primary key here and rolls the
    // whole batch back, profile update included.
    env.DB.prepare(`${INSERT_CLAIM} SELECT ?, ?, 'active', NULL, ?
      WHERE EXISTS (SELECT 1 FROM profiles WHERE account_id = ? AND handle_key = ? AND handle_changed_at = ?)`)
      .bind(key, accountId, now, accountId, key, now),
  ];
  if (oldKey) {
    statements.push(env.DB.prepare(`UPDATE handle_claims SET kind = 'held', expires_at = ?
      WHERE handle_key = ? AND account_id = ? AND kind = 'active'
      AND EXISTS (SELECT 1 FROM profiles WHERE account_id = ? AND handle_key = ?)`)
      .bind(now + HANDLE_HOLD_MS, oldKey, accountId, accountId, key));
  }
  let results;
  try { results = await env.DB.batch(statements); } catch (error) {
    if (isConstraintError(error)) return unavailable();
    throw error;
  }
  if (results[1].meta.changes !== 1) {
    // Another request moved the profile between our read and the batch.
    const fresh = await readHandleRow(env, accountId);
    const ends = nextHandleChange(fresh?.handle_changed_at);
    if (ends && ends > now) return { ok: false, status: 429, body: { code: 'handle_cooldown', availableAt: ends } };
    return unavailable();
  }
  return { ok: true, handle, handleChangedAt: now };
}

// Silent auto-assign. Gives the account the first free handle derived from its
// display name (then suffixes, then a generated player handle) with
// handle_changed_at left NULL so the player's first change skips the cooldown.
// Never fails for a name reason: the generated fallback always ends it. Returns
// { handle, assigned } (assigned is false when a handle already existed), or
// null when the profile row does not exist.
export async function ensureHandle(env, accountId, displayName, now = Date.now()) {
  const existing = await readHandleRow(env, accountId);
  if (!existing) return null;
  if (existing.handle_key) return { handle: existing.handle, assigned: false };
  const attempt = async (handle) => {
    const key = handleKey(handle);
    let results;
    try {
      results = await env.DB.batch([
        env.DB.prepare("DELETE FROM handle_claims WHERE kind = 'held' AND expires_at <= ?").bind(now),
        env.DB.prepare(`${INSERT_CLAIM} SELECT ?, ?, 'active', NULL, ?
          WHERE EXISTS (SELECT 1 FROM profiles WHERE account_id = ? AND handle_key IS NULL)`)
          .bind(key, accountId, now, accountId),
        env.DB.prepare(`UPDATE profiles SET handle = ?, handle_key = ?, handle_changed_at = NULL
          WHERE account_id = ? AND handle_key IS NULL
          AND EXISTS (SELECT 1 FROM handle_claims WHERE handle_key = ? AND account_id = ? AND kind = 'active')`)
          .bind(handle, key, accountId, key, accountId),
      ]);
    } catch (error) {
      if (isConstraintError(error)) return null;
      throw error;
    }
    if (results[2].meta.changes === 1) return { handle, assigned: true };
    // The profile gained a handle from another request in the meantime.
    const fresh = await readHandleRow(env, accountId);
    return fresh?.handle_key ? { handle: fresh.handle, assigned: false } : null;
  };
  for (const handle of handleCandidates(displayName)) {
    const done = await attempt(handle);
    if (done) return done;
  }
  // Every planned candidate was taken. Generated player handles are random
  // enough that one more round ends it; the loop is the safety net.
  for (let round = 0; round < 5; round += 1) {
    for (const handle of handleCandidates(null)) {
      const done = await attempt(handle);
      if (done) return done;
    }
  }
  throw new Error('could not assign a handle');
}

// The key a lookup binds. Malformed, reserved or barred input binds the
// sentinel '-', which can never be a stored key (keys are [a-z0-9] only), so
// those inputs still run the same indexed query and take the same time as a
// miss on a real-looking key. Nothing returns before the database is touched.
export const LOOKUP_SENTINEL_KEY = '-';
export function lookupKey(input) {
  const handle = canonicalizeHandle(input);
  if (!validateHandle(handle).ok) return LOOKUP_SENTINEL_KEY;
  const key = handleKey(handle);
  return handleKeyBlocked(key) ? LOOKUP_SENTINEL_KEY : key;
}

// The server-side exact-match lookup. It canonicalizes the query the same way
// as a claim, matches the folded key on the claim table's active rows, and
// returns null for anything invalid, unknown, reserved or held (the same
// answer, so nothing is revealed). Every input runs exactly one statement of
// the same shape (see lookupKey), so response timing does not separate
// "malformed" from "real but hidden".
export async function lookupByHandle(env, input) {
  const key = lookupKey(input);
  const row = await env.DB.prepare(`SELECT p.account_id, p.display_name, p.handle
    FROM handle_claims c JOIN profiles p ON p.account_id = c.account_id AND p.handle_key = c.handle_key
    WHERE c.handle_key = ? AND c.kind = 'active'`).bind(key).first();
  return row ? { accountId: row.account_id, displayName: row.display_name, handle: row.handle } : null;
}
