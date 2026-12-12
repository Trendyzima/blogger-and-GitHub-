-- Attach verified shared media-library assets to community discussions.
CREATE TABLE IF NOT EXISTS community_post_media(
 post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
 media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 3),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(post_id,media_asset_id)
);
CREATE INDEX IF NOT EXISTS idx_community_post_media_asset ON community_post_media(media_asset_id);
