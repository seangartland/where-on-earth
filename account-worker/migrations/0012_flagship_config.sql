-- Single-row global config the weekly flagship metric job writes and the
-- Daily hub reads. One row (id = 'current'); there is no per-player order.
CREATE TABLE IF NOT EXISTS flagship_config (
  id TEXT PRIMARY KEY,
  flagship TEXT NOT NULL CHECK (flagship IN ('pin', 'sketch')),
  evaluated_date TEXT NOT NULL,
  pin_sessions INTEGER NOT NULL,
  sketch_sessions INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
