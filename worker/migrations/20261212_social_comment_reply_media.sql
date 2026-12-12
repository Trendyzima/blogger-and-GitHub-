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

-- One reaction per member per reply; reaction changes are idempotent upserts.
CREATE TABLE IF NOT EXISTS social_comment_reply_reactions(
 reply_id TEXT NOT NULL REFERENCES social_comment_replies(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction TEXT NOT NULL CHECK(reaction IN ('heart','laugh','wow','sad','angry','fire','clap','pray')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(reply_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_social_comment_reply_reactions_reply ON social_comment_reply_reactions(reply_id,reaction);
