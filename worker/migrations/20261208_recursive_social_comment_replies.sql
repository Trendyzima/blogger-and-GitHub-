-- Upgrade existing D1 databases to arbitrarily nested local comment replies.
-- The deploy workflow runs this before worker/schema.sql after checking whether
-- parent_reply_id already exists. On a new database this creates the legacy
-- base table first, then adds the parent pointer before the full schema runs.
CREATE TABLE IF NOT EXISTS social_comment_replies(
 id TEXT PRIMARY KEY,
 parent_comment_id TEXT NOT NULL REFERENCES social_comments(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden','deleted')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE social_comment_replies
 ADD COLUMN parent_reply_id TEXT REFERENCES social_comment_replies(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_social_comment_replies_parent_recursive
 ON social_comment_replies(parent_comment_id,parent_reply_id,status,created_at ASC,id ASC);
CREATE INDEX IF NOT EXISTS idx_social_comment_replies_parent_reply
 ON social_comment_replies(parent_reply_id,status,created_at ASC,id ASC);
CREATE TRIGGER IF NOT EXISTS social_comment_replies_parent_root_insert
BEFORE INSERT ON social_comment_replies
WHEN NEW.parent_reply_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM social_comment_replies parent
 WHERE parent.id=NEW.parent_reply_id AND parent.parent_comment_id=NEW.parent_comment_id
)
BEGIN SELECT RAISE(ABORT,'reply parent must belong to the same root comment'); END;
CREATE TRIGGER IF NOT EXISTS social_comment_replies_parent_root_update
BEFORE UPDATE OF parent_reply_id,parent_comment_id ON social_comment_replies
WHEN NEW.parent_reply_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM social_comment_replies parent
 WHERE parent.id=NEW.parent_reply_id AND parent.parent_comment_id=NEW.parent_comment_id
)
BEGIN SELECT RAISE(ABORT,'reply parent must belong to the same root comment'); END;
