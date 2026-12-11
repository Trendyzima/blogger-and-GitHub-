-- SQLite cannot add a non-constant CURRENT_TIMESTAMP default to an existing table.
-- Add the nullable column, then backfill every existing public row from its canonical publish time.
ALTER TABLE blogger_public_posts ADD COLUMN source_updated_at TEXT;
UPDATE blogger_public_posts SET source_updated_at=published_at WHERE source_updated_at IS NULL OR source_updated_at='';
CREATE INDEX IF NOT EXISTS idx_blogger_public_posts_source_updated ON blogger_public_posts(source_updated_at DESC,post_key);
