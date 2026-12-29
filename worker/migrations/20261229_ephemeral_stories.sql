-- Ephemeral Stories: durable metadata, explicit expiry and audience-aware access.
-- Media bytes remain on the member's own Blogger origin; D1 stores references only.
CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL DEFAULT '' CHECK(length(body) <= 2000),
  media_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  audience TEXT NOT NULL DEFAULT 'public' CHECK(audience IN ('public','followers')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','removed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  CHECK(length(body) > 0 OR media_asset_id IS NOT NULL),
  CHECK(audience = 'public' OR media_asset_id IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_stories_active_expiry
  ON stories(status, expires_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_owner_expiry
  ON stories(user_id, status, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_media_asset
  ON stories(media_asset_id) WHERE media_asset_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS story_views (
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(story_id, viewer_id)
);
CREATE INDEX IF NOT EXISTS idx_story_views_story
  ON story_views(story_id, viewed_at DESC);

CREATE TABLE IF NOT EXISTS story_reactions (
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL CHECK(reaction IN ('heart','clap','laugh','fire')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(story_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_story_reactions_story
  ON story_reactions(story_id, created_at DESC);
