-- Allow replies to reference verified, owner-registered Blogger media assets.
-- Media bytes remain in Blogger; this table stores only an ordered attachment reference.
CREATE TABLE IF NOT EXISTS social_comment_reply_media(
 reply_id TEXT NOT NULL REFERENCES social_comment_replies(id) ON DELETE CASCADE,
 media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 3),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(reply_id,media_asset_id),
 UNIQUE(reply_id,position)
);
CREATE INDEX IF NOT EXISTS idx_social_comment_reply_media_asset ON social_comment_reply_media(media_asset_id);
