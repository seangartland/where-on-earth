CREATE TABLE IF NOT EXISTS daily_draw_sessions (
  account_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  seed_version INTEGER NOT NULL,
  target_ids TEXT NOT NULL,
  rounds TEXT NOT NULL DEFAULT '[]',
  total INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  completed_at INTEGER,
  PRIMARY KEY (account_id, local_date)
);

CREATE INDEX IF NOT EXISTS daily_draw_sessions_date_account_idx
  ON daily_draw_sessions (local_date, account_id);
