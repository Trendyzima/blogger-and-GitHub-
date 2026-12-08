-- Per-post revisions ensure a mutation invalidates every cached feed batch containing that post.
CREATE TABLE IF NOT EXISTS feed_engagement_versions(
 post_key TEXT PRIMARY KEY,
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
