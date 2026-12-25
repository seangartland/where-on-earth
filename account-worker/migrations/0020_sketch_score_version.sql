-- Sketch scoring v2 (ANSWER-OPUS-SKETCH-SCORING.md, approved 2026-12-25).
-- place_bests had no version and no room for an archival total. These
-- columns are written only by scripts/rescore-sketch-v2.mjs; the live write
-- path does not use them, so a pending migration cannot break a save.
--   score_version   1 until rescored, 2 after (a missing value reads as 1)
--   v1_best_total   the best total as scored under v1, archived by the rescore
--   rescore_status  'exact' or 'rescored_approx'; NULL when never rescored
--   rescored_source the source_round the rescore wrote. The two archival
--                   fields above describe the current best only while
--                   source_round = rescored_source; after a later, better
--                   round replaces the best they are stale.
ALTER TABLE place_bests ADD COLUMN score_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE place_bests ADD COLUMN v1_best_total INTEGER;
ALTER TABLE place_bests ADD COLUMN rescore_status TEXT;
ALTER TABLE place_bests ADD COLUMN rescored_source TEXT;
