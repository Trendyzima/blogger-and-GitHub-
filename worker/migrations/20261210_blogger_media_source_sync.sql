-- Track the relationship between each Blogger post and its verified media.
-- This is metadata only: media bytes remain stored and managed by Blogger.
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_assets_owner_blog_id ON media_assets(owner_id,blog_id,id);

CREATE TABLE IF NOT EXISTS blogger_media_sources(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 blogger_post_id TEXT NOT NULL,
 media_asset_id TEXT NOT NULL,
 source_updated_at TEXT,
 source_status TEXT NOT NULL DEFAULT 'active' CHECK(source_status IN ('active','removed')),
 first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,blog_id,blogger_post_id,media_asset_id),
 FOREIGN KEY(owner_id,blog_id,media_asset_id) REFERENCES media_assets(owner_id,blog_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_blogger_media_sources_post
 ON blogger_media_sources(owner_id,blog_id,blogger_post_id,source_status);
CREATE INDEX IF NOT EXISTS idx_blogger_media_sources_asset
 ON blogger_media_sources(media_asset_id,source_status);
