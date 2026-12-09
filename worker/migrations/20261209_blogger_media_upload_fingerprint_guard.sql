-- Prevent two different client idempotency keys from creating duplicate Blogger drafts.
-- Failed jobs are excluded so a clean retry can reserve a new provider attempt.
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_upload_jobs_owner_fingerprint_active
 ON media_upload_jobs(owner_id,request_fingerprint)
 WHERE status IN ('uploading','verifying','verified','unknown');
