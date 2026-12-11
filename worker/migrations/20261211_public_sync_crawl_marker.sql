-- Persist the start of a multi-invocation full crawl until its final page succeeds.
ALTER TABLE blogger_video_sync_state ADD COLUMN crawl_started_at TEXT;
