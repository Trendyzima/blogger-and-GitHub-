-- YouTube is an external playback source, never a Testagram media-storage destination.
-- Persist only OAuth credentials and bounded API metadata. Never persist video bytes.
CREATE TABLE IF NOT EXISTS youtube_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  channel_title TEXT NOT NULL DEFAULT '',
  encrypted_refresh_token TEXT NOT NULL,
  granted_scopes TEXT NOT NULL,
  sync_enabled INTEGER NOT NULL DEFAULT 1 CHECK(sync_enabled IN (0,1)),
  connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_connections_channel ON youtube_connections(channel_id);

CREATE TABLE IF NOT EXISTS youtube_public_videos (
  video_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  canonical_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  channel_title TEXT NOT NULL DEFAULT '',
  published_at TEXT NOT NULL,
  thumbnail_url TEXT,
  privacy_status TEXT NOT NULL CHECK(privacy_status='public'),
  embeddable INTEGER NOT NULL CHECK(embeddable=1),
  made_for_kids INTEGER CHECK(made_for_kids IN (0,1)),
  excluded_at TEXT,
  metadata_refreshed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_youtube_public_videos_feed ON youtube_public_videos(published_at DESC,video_id);
CREATE INDEX IF NOT EXISTS idx_youtube_public_videos_owner ON youtube_public_videos(owner_id,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_youtube_public_videos_refresh ON youtube_public_videos(metadata_refreshed_at);

CREATE TABLE IF NOT EXISTS youtube_sync_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  next_page_token TEXT,
  crawl_started_at TEXT,
  last_synced_at TEXT,
  last_error_code TEXT,
  lease_until TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
