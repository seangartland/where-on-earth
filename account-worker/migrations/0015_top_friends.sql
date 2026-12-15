-- The player's ordered top-friends pin list (at most five friend IDs) as a
-- JSON array on the profile row it belongs to. Reads drop IDs that are no
-- longer friends, so a removed friend never renders or takes a slot.
ALTER TABLE profiles ADD COLUMN top_friends TEXT;
