-- General-purpose transactional service-event outbox.
-- Event payloads are metadata-only; no credentials, post bodies, or media bytes.
CREATE TABLE IF NOT EXISTS platform_service_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  producer TEXT NOT NULL CHECK(producer='main'),
  schema_version INTEGER NOT NULL CHECK(schema_version=1),
  canonical_payload TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  CHECK(expires_at>created_at)
);
CREATE INDEX IF NOT EXISTS idx_platform_service_events_expiry
  ON platform_service_events(expires_at);

CREATE TABLE IF NOT EXISTS platform_service_event_deliveries (
  event_id TEXT NOT NULL REFERENCES platform_service_events(event_id) ON DELETE CASCADE,
  consumer_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending'
    CHECK(state IN ('pending','leased','retry','acknowledged','dead_letter')),
  attempt INTEGER NOT NULL DEFAULT 0 CHECK(attempt>=0),
  next_attempt_at INTEGER NOT NULL,
  lease_until INTEGER,
  lease_generation INTEGER NOT NULL DEFAULT 0 CHECK(lease_generation>=0),
  ack_digest TEXT,
  ack_key_id TEXT,
  last_error_code TEXT,
  terminal_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(event_id,consumer_id)
);
CREATE INDEX IF NOT EXISTS idx_platform_service_event_delivery_due
  ON platform_service_event_deliveries(consumer_id,state,next_attempt_at,created_at);
CREATE INDEX IF NOT EXISTS idx_platform_service_event_delivery_lease
  ON platform_service_event_deliveries(state,lease_until);
CREATE INDEX IF NOT EXISTS idx_platform_service_event_delivery_metrics
  ON platform_service_event_deliveries(state,created_at);

CREATE INDEX IF NOT EXISTS idx_platform_service_event_delivery_terminal
  ON platform_service_event_deliveries(state,terminal_at);
