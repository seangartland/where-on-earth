-- Unique handles (@sean) beside the free display name. Additive only: the old
-- worker ignores every column and table here.
--
-- handle_claims is the authority. One row per folded key (no underscores,
-- 0 as o, 1 as l), either 'active' (the owner's current handle) or 'held' (a
-- released handle only its previous owner may reclaim until expires_at). A
-- rename swaps the two rows in one batch. profiles keeps handle, handle_key
-- and handle_changed_at purely for reads; its unique index is a second
-- guard, not the protection (a released name lives on in handle_claims).
ALTER TABLE profiles ADD COLUMN handle TEXT;
ALTER TABLE profiles ADD COLUMN handle_key TEXT;
-- epoch ms of the last player-chosen change. NULL = auto-assigned (or never
-- changed), so the first change after an auto-assign skips the cooldown.
ALTER TABLE profiles ADD COLUMN handle_changed_at INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_handle_key_uq ON profiles (handle_key);

CREATE TABLE IF NOT EXISTS handle_claims (
  handle_key TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('active', 'held')),
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  CHECK ((kind = 'active' AND expires_at IS NULL) OR (kind = 'held' AND expires_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS handle_claims_account_idx ON handle_claims (account_id, kind);
