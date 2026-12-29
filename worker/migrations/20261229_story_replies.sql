-- Text replies for ephemeral Stories. Replies inherit Story visibility and expire with the parent Story.
-- No media bytes or permanent post content are stored here.
CREATE TABLE IF NOT EXISTS story_replies (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_story_replies_story_time
  ON story_replies(story_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_story_replies_user_time
  ON story_replies(user_id, created_at DESC);
