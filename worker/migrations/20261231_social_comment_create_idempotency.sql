-- Durable request deduplication for Main Worker /api/comments.
-- The comment and idempotency row are inserted in one D1 batch.
CREATE TABLE IF NOT EXISTS social_comment_create_idempotency (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL CHECK(length(key_hash)=43),
  request_hash TEXT NOT NULL CHECK(length(request_hash)=43),
  comment_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id,key_hash),
  UNIQUE(comment_id)
);
CREATE INDEX IF NOT EXISTS idx_social_comment_create_idempotency_created
  ON social_comment_create_idempotency(created_at);
