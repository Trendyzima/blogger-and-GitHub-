-- Add an indexed post-key lookup for aggregate bookmark counts.
CREATE INDEX IF NOT EXISTS idx_saved_posts_post ON saved_posts(post_key,saved_at DESC);
