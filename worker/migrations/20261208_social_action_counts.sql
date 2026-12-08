-- Add a post-key lookup index for public aggregate bookmark counts.
-- Idempotent so production and preview D1 databases can safely apply it more than once.
CREATE INDEX IF NOT EXISTS idx_saved_posts_post
  ON saved_posts(post_key,saved_at DESC);
