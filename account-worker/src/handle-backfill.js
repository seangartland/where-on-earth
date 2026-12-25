// Pure planning for the handle backfill, so the dry run, the apply and the
// tests all use one rule. Input rows come from profiles joined to "user";
// existing claims are the keys already owned or still held.
//
// Collision rule: the account with the oldest createdAt keeps the plain
// derived handle; later accounts take the next free suffix (sean2, sean3).
// Planning is deterministic (no randomness) and skips accounts that already
// have a handle, which is what makes a re-run (the final sweep after rollout)
// safe: it only ever proposes handles for accounts still without one.
import { claimableHandle, deriveBase, handleKey } from './handle-rules.js';

export const BACKFILL_SELECT = `SELECT p.account_id, p.display_name, u.createdAt AS created_at
FROM profiles p JOIN "user" u ON u.id = p.account_id
WHERE p.handle_key IS NULL AND p.display_name IS NOT NULL AND TRIM(p.display_name) != ''
ORDER BY u.createdAt, p.account_id`;

export const CLAIMS_SELECT = 'SELECT handle_key FROM handle_claims';

function* candidates(displayName) {
  const base = deriveBase(displayName);
  if (base.length >= 3 && /^[a-z]/.test(base)) {
    yield base;
    for (let n = 2; n <= 99; n += 1) yield `${base.slice(0, 20 - String(n).length).replace(/_+$/, '')}${n}`;
  }
  for (let n = 1; n <= 9999; n += 1) yield `player${String(n).padStart(4, '0')}`;
}

// rows: [{ account_id, display_name, created_at }], claimedKeys: iterable of
// keys. Returns [{ accountId, displayName, handle, key }] in claim order.
export function planHandleBackfill(rows, claimedKeys = []) {
  const taken = new Set(claimedKeys);
  const ordered = [...rows].sort((a, b) => (Number(a.created_at) - Number(b.created_at))
    || String(a.account_id).localeCompare(String(b.account_id)));
  const plan = [];
  for (const row of ordered) {
    for (const handle of candidates(row.display_name)) {
      const key = handleKey(handle);
      if (taken.has(key) || !claimableHandle(handle)) continue;
      taken.add(key);
      plan.push({ accountId: row.account_id, displayName: row.display_name, handle, key });
      break;
    }
  }
  return plan;
}

const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;

// Idempotent SQL for one planned row: the claim is INSERT OR IGNORE (a key
// someone took since the plan stays theirs) and the profile only changes when
// it still has no handle and the claim is its own. A re-run is a no-op.
export function backfillStatements(item, now) {
  return [
    `INSERT OR IGNORE INTO handle_claims (handle_key, account_id, kind, expires_at, created_at) SELECT ${quote(item.key)}, ${quote(item.accountId)}, 'active', NULL, ${Number(now)} WHERE EXISTS (SELECT 1 FROM profiles WHERE account_id = ${quote(item.accountId)} AND handle_key IS NULL);`,
    `UPDATE profiles SET handle = ${quote(item.handle)}, handle_key = ${quote(item.key)}, handle_changed_at = NULL WHERE account_id = ${quote(item.accountId)} AND handle_key IS NULL AND EXISTS (SELECT 1 FROM handle_claims WHERE handle_key = ${quote(item.key)} AND account_id = ${quote(item.accountId)} AND kind = 'active');`,
  ];
}
