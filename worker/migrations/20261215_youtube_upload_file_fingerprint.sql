-- Bind each resumable upload idempotency key to the exact selected file identity.
-- The client computes this bounded-memory fingerprint from ordered SHA-256 digests
-- of the same 8 MiB blocks used by the resumable upload protocol.
ALTER TABLE youtube_upload_jobs ADD COLUMN file_fingerprint TEXT NOT NULL DEFAULT '';
