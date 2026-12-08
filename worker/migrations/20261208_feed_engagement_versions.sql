-- Version aggregate feed engagement cache entries per post so likes, replies,
-- reposts, bookmarks and quotes become visible immediately after a successful write.
CREATE TABLE IF NOT EXISTS feed_engagement_versions(
 post_key TEXT PRIMARY KEY,
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
