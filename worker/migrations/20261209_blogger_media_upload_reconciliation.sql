-- Persist a deterministic provider-side marker and original metadata so a
-- timed-out upload can be found and verified without creating another draft.
ALTER TABLE media_upload_jobs ADD COLUMN provider_marker TEXT;
ALTER TABLE media_upload_jobs ADD COLUMN media_kind TEXT;
ALTER TABLE media_upload_jobs ADD COLUMN mime_type TEXT;
ALTER TABLE media_upload_jobs ADD COLUMN filename TEXT;
ALTER TABLE media_upload_jobs ADD COLUMN bytes INTEGER;
ALTER TABLE media_upload_jobs ADD COLUMN alt_text TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_upload_jobs_provider_marker
 ON media_upload_jobs(provider_marker) WHERE provider_marker IS NOT NULL;
