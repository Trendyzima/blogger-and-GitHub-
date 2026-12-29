-- Owner-controlled Story archive. Expired Stories remain visible only to their creator.
-- Media remains on the creator's Blogger origin; this table stores references only.
CREATE TABLE IF NOT EXISTS story_archives (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, story_id)
);
CREATE INDEX IF NOT EXISTS idx_story_archives_owner_time
  ON story_archives(user_id, archived_at DESC, story_id DESC);
