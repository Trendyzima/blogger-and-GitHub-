-- Prevent overlapping scheduled/manual syncs for the same member-owned Blogger blog.
-- Failures are isolated per blog and retried with bounded exponential backoff.
ALTER TABLE blogger_video_sync_state ADD COLUMN lease_token TEXT;
ALTER TABLE blogger_video_sync_state ADD COLUMN lease_expires_at TEXT;
ALTER TABLE blogger_video_sync_state ADD COLUMN retry_after TEXT;
ALTER TABLE blogger_video_sync_state ADD COLUMN failure_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blogger_video_sync_state ADD COLUMN last_error_code TEXT;

CREATE INDEX IF NOT EXISTS idx_blogger_video_sync_lease_due
  ON blogger_video_sync_state(retry_after, lease_expires_at, last_synced_at);
