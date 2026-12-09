-- Idempotent upload ledger. Media binaries stay in Blogger; D1 stores lifecycle metadata only.
CREATE TABLE IF NOT EXISTS media_upload_jobs(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 media_identity_id TEXT NOT NULL REFERENCES testagram_media_identities(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 idempotency_key TEXT NOT NULL,
 request_fingerprint TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('uploading','verifying','verified','failed','unknown')),
 provider_post_id TEXT,
 media_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
 error_code TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_media_upload_jobs_owner_status ON media_upload_jobs(owner_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_upload_jobs_expiry ON media_upload_jobs(updated_at);
