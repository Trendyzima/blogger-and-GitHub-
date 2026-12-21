-- Durable, idempotent scheduling state for the optional metadata-only VPS video-feed lane.
-- Blogger remains the media origin; Cloudflare D1 remains the durable queue/audit authority.
CREATE TABLE IF NOT EXISTS blogger_vps_video_ingest_state (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
  job_id TEXT,
  etag TEXT,
  last_modified TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  last_dispatched_at TEXT,
  last_succeeded_at TEXT,
  retry_after TEXT,
  failure_count INTEGER NOT NULL DEFAULT 0,
  last_error_code TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, blog_id)
);

CREATE INDEX IF NOT EXISTS idx_blogger_vps_video_ingest_due
  ON blogger_vps_video_ingest_state(retry_after, lease_expires_at, last_dispatched_at, last_succeeded_at);
