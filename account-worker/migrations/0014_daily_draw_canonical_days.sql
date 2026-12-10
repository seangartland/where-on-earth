-- One immutable five-target deal per local Sketch date. This contains no
-- account data and is safe to expose through the public canonical read route.
CREATE TABLE IF NOT EXISTS daily_draw_canonical_days (
  local_date TEXT PRIMARY KEY,
  target_ids TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
