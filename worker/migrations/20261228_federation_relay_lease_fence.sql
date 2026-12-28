-- Additive fencing fields for optional outbound federation relay leases.
-- Main/D1 remains authoritative; no row contents or existing delivery state are rewritten.
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_job_id TEXT;
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_lease_token TEXT;
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_lease_expires_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_federation_delivery_relay_lease
  ON federation_delivery_jobs(relay_lease_expires_at,status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_federation_delivery_relay_job_id
  ON federation_delivery_jobs(relay_job_id) WHERE relay_job_id IS NOT NULL;
