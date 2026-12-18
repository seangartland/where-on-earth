-- One reusable, revocable invitation per account. Tokens themselves never
-- reach storage; replacing token_hash revokes every copy of the old link.
CREATE TABLE IF NOT EXISTS personal_invites (
  account_id TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
