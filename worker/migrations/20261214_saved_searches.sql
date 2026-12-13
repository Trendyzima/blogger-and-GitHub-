CREATE TABLE IF NOT EXISTS user_saved_searches (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 60),
  query TEXT NOT NULL CHECK(length(query) BETWEEN 2 AND 240),
  query_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, query_key)
);
CREATE INDEX IF NOT EXISTS idx_user_saved_searches_user_updated
  ON user_saved_searches(user_id, updated_at DESC);
