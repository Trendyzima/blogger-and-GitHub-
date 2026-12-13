-- YouTube channel synchronization is metadata-only. Video binaries remain on YouTube.
-- Testagram publishes source-attributed embeds into each member's own Blogger blog.
CREATE TABLE IF NOT EXISTS youtube_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  encrypted_refresh_token TEXT NOT NULL,
  google_sub TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  channel_title TEXT NOT NULL DEFAULT '',
  uploads_playlist_id TEXT NOT NULL,
  granted_scopes TEXT NOT NULL,
  sync_enabled INTEGER NOT NULL DEFAULT 1 CHECK(sync_enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS youtube_sync_state (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
  page_token TEXT,
  backfill_complete INTEGER NOT NULL DEFAULT 0 CHECK(backfill_complete IN (0,1)),
  lease_until INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT,
  last_error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id,blog_id)
);
CREATE INDEX IF NOT EXISTS idx_youtube_sync_due ON youtube_sync_state(lease_until,last_synced_at);

CREATE TABLE IF NOT EXISTS youtube_video_posts (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
  video_id TEXT NOT NULL,
  blogger_post_id TEXT NOT NULL,
  blogger_post_url TEXT,
  title TEXT NOT NULL DEFAULT '',
  source_updated_at TEXT,
  source_status TEXT NOT NULL DEFAULT 'public' CHECK(source_status IN ('public','unavailable','deleted')),
  first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(owner_id,blog_id,video_id),
  UNIQUE(blog_id,blogger_post_id)
);
CREATE INDEX IF NOT EXISTS idx_youtube_video_posts_owner ON youtube_video_posts(owner_id,last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_youtube_video_posts_video ON youtube_video_posts(video_id);
