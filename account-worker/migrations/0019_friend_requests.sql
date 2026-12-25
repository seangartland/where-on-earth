-- Friend requests from handle search. Additive only: the old worker ignores
-- every table and column here. friendships stays the truth for being friends;
-- this table only holds the asking.
CREATE TABLE IF NOT EXISTS friend_requests (
  id             TEXT PRIMARY KEY,                -- random, opaque to clients
  from_id        TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  to_id          TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  pair_key       TEXT NOT NULL,                   -- min(from,to) || ':' || max(from,to)
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  source         TEXT NOT NULL DEFAULT 'handle' CHECK (source IN ('handle')),
  created_at     INTEGER NOT NULL,
  expires_at     INTEGER NOT NULL,                -- created_at + 30 days
  responded_at   INTEGER,                         -- accept, decline or cancel time
  seen_at        INTEGER,                         -- recipient saw it (badge)
  accept_seen_at INTEGER,                         -- sender saw the acceptance (badge)
  CHECK (from_id != to_id)
);
-- One open request per unordered pair.
CREATE UNIQUE INDEX IF NOT EXISTS friend_requests_pending_pair_uq
  ON friend_requests (pair_key) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS friend_requests_to_idx   ON friend_requests (to_id, status, expires_at);
CREATE INDEX IF NOT EXISTS friend_requests_from_idx ON friend_requests (from_id, status, expires_at);
CREATE INDEX IF NOT EXISTS friend_requests_pair_idx ON friend_requests (pair_key, from_id, expires_at);

-- Who can send me requests: 1 = anyone with my handle, 0 = nobody (invite links only).
ALTER TABLE profiles ADD COLUMN requests_open INTEGER NOT NULL DEFAULT 1;

-- Lookup rate limit. bucket is 'a:<account id>' or 'ip:<hmac of ip>'. No raw IPs.
CREATE TABLE IF NOT EXISTS lookup_events (
  bucket     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lookup_events_bucket_idx ON lookup_events (bucket, created_at);
