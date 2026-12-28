-- Distinct relay lifecycle metadata; delivery status remains the existing constrained authority.
-- Main/D1 owns durable delivery state. Instabox receives only metadata and a one-shot capability.
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_state TEXT NOT NULL DEFAULT 'none'
  CHECK(relay_state IN ('none','offered','accepted','executing','ack_pending','acknowledged','rejected','expired'));
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_capability_hash TEXT;
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_ack_status INTEGER;
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_acknowledged_at INTEGER;
ALTER TABLE federation_delivery_jobs ADD COLUMN relay_last_event_at INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_federation_delivery_relay_job
  ON federation_delivery_jobs(relay_job_id) WHERE relay_job_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_federation_delivery_relay_state
  ON federation_delivery_jobs(relay_state,relay_lease_expires_at,status);
