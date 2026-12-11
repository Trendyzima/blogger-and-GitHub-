-- Track the last successful full crawl that observed each public Blogger post.
ALTER TABLE blogger_public_posts ADD COLUMN last_seen_at TEXT;
CREATE INDEX IF NOT EXISTS idx_blogger_public_posts_creator_sync ON blogger_public_posts(owner_id,blog_id,last_seen_at);
