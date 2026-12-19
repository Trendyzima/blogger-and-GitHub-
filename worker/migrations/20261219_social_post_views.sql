-- Privacy-preserving public post views.
-- Daily unique viewer hashes are short-lived; aggregate counts persist.
CREATE TABLE IF NOT EXISTS post_view_daily_counts (
  post_key TEXT NOT NULL,
  view_day TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  PRIMARY KEY (post_key, view_day)
);
CREATE INDEX IF NOT EXISTS idx_post_view_daily_counts_day
  ON post_view_daily_counts(view_day, post_key);
CREATE TABLE IF NOT EXISTS post_view_dedup (
  post_key TEXT NOT NULL,
  viewer_hash TEXT NOT NULL,
  view_day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (post_key, viewer_hash, view_day)
);
CREATE INDEX IF NOT EXISTS idx_post_view_dedup_created
  ON post_view_dedup(created_at);
