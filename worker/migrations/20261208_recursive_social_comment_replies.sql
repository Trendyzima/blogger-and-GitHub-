-- Apply once to existing Testagram D1 databases before deploying the recursive reply Worker.
-- Existing one-level replies remain root replies because parent_reply_id defaults to NULL.
ALTER TABLE social_comment_replies
  ADD COLUMN parent_reply_id TEXT REFERENCES social_comment_replies(id) ON DELETE CASCADE;

DROP INDEX IF EXISTS idx_social_comment_replies_parent;

DROP INDEX IF EXISTS idx_social_comment_replies_parent;

CREATE INDEX IF NOT EXISTS idx_social_comment_replies_parent
  ON social_comment_replies(parent_comment_id,parent_reply_id,status,created_at ASC,id ASC);

CREATE INDEX IF NOT EXISTS idx_social_comment_replies_parent_reply
  ON social_comment_replies(parent_reply_id,status,created_at ASC,id ASC);

CREATE INDEX IF NOT EXISTS idx_saved_posts_post ON saved_posts(post_key,saved_at DESC);
