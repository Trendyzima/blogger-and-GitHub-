-- Reconcile historical duplicate upload reservations before enforcing the live uniqueness guard.
-- Keep the best existing row (prefer an already-linked Blogger media asset, then a provider post,
-- then the most advanced state). Retire duplicate ledger rows without deleting their media_assets
-- or Blogger post references, so the media library and forensic history remain intact.
WITH ranked_uploads AS (
 SELECT id,
        ROW_NUMBER() OVER (
          PARTITION BY owner_id,request_fingerprint
          ORDER BY CASE WHEN media_asset_id IS NOT NULL THEN 0 ELSE 1 END,
                   CASE WHEN provider_post_id IS NOT NULL THEN 0 ELSE 1 END,
                   CASE status WHEN 'verified' THEN 0 WHEN 'verifying' THEN 1 WHEN 'uploading' THEN 2 WHEN 'unknown' THEN 3 ELSE 4 END,
                   updated_at DESC,created_at ASC,id ASC
        ) AS duplicate_rank
 FROM media_upload_jobs
 WHERE request_fingerprint IS NOT NULL
   AND request_fingerprint<>''
   AND status IN ('uploading','verifying','verified','unknown')
)
UPDATE media_upload_jobs
SET status='failed',
    error_code=COALESCE(error_code,'duplicate_fingerprint_superseded'),
    updated_at=CURRENT_TIMESTAMP
WHERE id IN (SELECT id FROM ranked_uploads WHERE duplicate_rank>1);

-- Failed historical rows remain queryable but no longer reserve a fingerprint.
-- Empty legacy fingerprints are excluded; new Testagram fingerprints are validated SHA-256 base64url.
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_upload_jobs_owner_fingerprint_active
 ON media_upload_jobs(owner_id,request_fingerprint)
 WHERE request_fingerprint IS NOT NULL
   AND request_fingerprint<>''
   AND status IN ('uploading','verifying','verified','unknown');
