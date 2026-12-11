-- Durable full-crawl reconciliation markers for the shared public content index.
ALTER TABLE blogger_public_posts ADD COLUMN last_seen_at TEXT;
ALTER TABLE blogger_video_sync_state ADD COLUMN crawl_started_at TEXT;
CREATE INDEX IF NOT EXISTS idx_blogger_public_posts_creator_sync ON blogger_public_posts(owner_id,blog_id,last_seen_at);
