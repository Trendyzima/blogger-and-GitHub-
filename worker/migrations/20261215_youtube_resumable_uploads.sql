ALTER TABLE youtube_public_videos ADD COLUMN is_testagram_upload INTEGER NOT NULL DEFAULT 0 CHECK(is_testagram_upload IN (0,1));
-- Owner-scoped YouTube resumable uploads. Session URLs are encrypted capabilities, never returned to clients.
CREATE TABLE IF NOT EXISTS youtube_upload_jobs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL CHECK(mime_type IN ('video/mp4','video/webm','video/quicktime')),
  total_bytes INTEGER NOT NULL CHECK(total_bytes BETWEEN 1 AND 2147483648),
  uploaded_bytes INTEGER NOT NULL DEFAULT 0 CHECK(uploaded_bytes BETWEEN 0 AND total_bytes),
  privacy_status TEXT NOT NULL CHECK(privacy_status IN ('public','unlisted','private')),
  encrypted_session_url TEXT NOT NULL,
  video_id TEXT,
  status TEXT NOT NULL DEFAULT 'uploading' CHECK(status IN ('uploading','processing','succeeded','failed','expired')),
  lease_until TEXT,
  last_error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_youtube_upload_jobs_owner ON youtube_upload_jobs(owner_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_youtube_upload_jobs_status ON youtube_upload_jobs(status,updated_at);
