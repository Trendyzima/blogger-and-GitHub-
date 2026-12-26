-- Bounded retention indexes for ephemeral metadata only.
-- Verified Blogger media assets and active Blogger post-to-media references are never deleted.
CREATE INDEX IF NOT EXISTS idx_media_upload_jobs_failed_retention
  ON media_upload_jobs(status, updated_at)
  WHERE status = 'failed';

CREATE INDEX IF NOT EXISTS idx_federated_media_import_terminal_retention
  ON federated_media_import_jobs(status, updated_at)
  WHERE status IN ('permanent_failure', 'blocked');

CREATE INDEX IF NOT EXISTS idx_blogger_media_sources_removed_retention
  ON blogger_media_sources(source_status, updated_at)
  WHERE source_status = 'removed';
