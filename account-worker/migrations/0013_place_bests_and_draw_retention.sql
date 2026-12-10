-- Per-place best scores (Pin + Sketch) and durable Sketch draw retention.
-- place_bests is the self-contained best record; it never joins back to a
-- pruned session. daily_draw_completions and daily_draw_served decouple the
-- flagship metric and recent-served dealing from daily_draw_sessions so the
-- prune cannot break them.

CREATE TABLE IF NOT EXISTS place_bests (
  account_id     TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  game           TEXT NOT NULL CHECK (game IN ('pin', 'sketch')),
  target_id      TEXT NOT NULL,
  best_total     INTEGER NOT NULL CHECK (best_total BETWEEN 0 AND 1000),
  distance_km    REAL,
  location_score INTEGER CHECK (location_score BETWEEN 0 AND 1000),
  shape_score    INTEGER CHECK (shape_score BETWEEN 0 AND 1000),
  size_score     INTEGER CHECK (size_score BETWEEN 0 AND 1000),
  achieved_date  TEXT NOT NULL,
  source_round   TEXT NOT NULL,
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (account_id, game, target_id),
  CHECK (
    (game = 'pin' AND distance_km IS NOT NULL
      AND location_score IS NULL AND shape_score IS NULL AND size_score IS NULL)
    OR
    (game = 'sketch' AND distance_km IS NULL
      AND location_score IS NOT NULL AND shape_score IS NOT NULL AND size_score IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS place_bests_account_game_idx
  ON place_bests (account_id, game, target_id);

CREATE TABLE IF NOT EXISTS daily_draw_completions (
  account_id   TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  local_date   TEXT NOT NULL,
  total        INTEGER NOT NULL,
  completed_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, local_date)
);
CREATE INDEX IF NOT EXISTS daily_draw_completions_date_idx
  ON daily_draw_completions (local_date);

CREATE TABLE IF NOT EXISTS daily_draw_served (
  account_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  target_ids TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, local_date)
);
CREATE INDEX IF NOT EXISTS daily_draw_served_date_idx
  ON daily_draw_served (local_date);
