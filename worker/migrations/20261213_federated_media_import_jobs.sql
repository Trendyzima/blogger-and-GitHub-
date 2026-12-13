-- Per-member, per-blog Fediverse media import lifecycle.
-- D1 stores metadata and provider references only; never store media bytes here.
-- Blogger is the primary destination. Other Google-hosted destinations remain
-- explicit pending states until a supported provider integration is verified.
CREATE TABLE IF NOT EXISTS federated_media_import_jobs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
  object_id TEXT NOT NULL,
  actor_url TEXT NOT NULL,
  source_media_url TEXT NOT NULL,
  source_media_type TEXT NOT NULL,
  source_media_name TEXT NOT NULL DEFAULT '',
  media_class TEXT NOT NULL CHECK(media_class IN ('image','video','audio','document')),
  destination_provider TEXT NOT NULL CHECK(destination_provider IN ('blogger_mail2blogger','blogger_native_editor','google_hosted_pending')),
  status TEXT NOT NULL CHECK(status IN (
    'awaiting_rights','queued','fetching','validated','upload_pending',
    'uploading','awaiting_native_editor','awaiting_external_host',
    'verified','retryable_failure','permanent_failure','blocked'
  )),
  visibility_snapshot TEXT NOT NULL CHECK(visibility_snapshot='public'),
  rights_confirmed_at TEXT,
  rights_basis TEXT,
  fingerprint TEXT NOT NULL,
  provider_upload_job_id TEXT,
  provider_asset_id TEXT,
  provider_media_url TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
  next_attempt_at TEXT,
  last_error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner_id,blog_id,object_id,fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_federated_media_import_due
  ON federated_media_import_jobs(status,next_attempt_at,created_at);

CREATE INDEX IF NOT EXISTS idx_federated_media_import_owner
  ON federated_media_import_jobs(owner_id,blog_id,created_at DESC);

CREATE INDEX IF NOT EXISTS idx_federated_media_import_object
  ON federated_media_import_jobs(object_id,status);

-- The database intentionally has no BLOB column: remote media bytes must flow
-- directly from a bounded fetch to an approved provider and must never persist
-- in D1, KV, Durable Objects, Cache API or R2.
