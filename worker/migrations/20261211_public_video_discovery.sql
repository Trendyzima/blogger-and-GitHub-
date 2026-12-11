ALTER TABLE blogger_public_posts ADD COLUMN thumbnail_url TEXT;

CREATE TABLE IF NOT EXISTS blogger_video_sync_state(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 page_token TEXT,
 completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
 last_synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,blog_id)
);
CREATE INDEX IF NOT EXISTS idx_blogger_video_sync_due ON blogger_video_sync_state(completed,last_synced_at);
