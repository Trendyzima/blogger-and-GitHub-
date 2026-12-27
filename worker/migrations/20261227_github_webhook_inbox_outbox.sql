-- Project-wide GitHub webhook inbox and durable outbox.
-- Store normalized metadata and a body digest only; never persist raw webhook payloads.
CREATE TABLE IF NOT EXISTS github_webhook_deliveries (
 delivery_id TEXT PRIMARY KEY,
 event_name TEXT NOT NULL,
 repository TEXT,
 action TEXT,
 sender TEXT,
 installation_id INTEGER,
 payload_sha256 TEXT NOT NULL,
 received_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_github_webhook_deliveries_repo_received
 ON github_webhook_deliveries(repository, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_github_webhook_deliveries_event_received
 ON github_webhook_deliveries(event_name, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_github_webhook_deliveries_created
 ON github_webhook_deliveries(created_at);

CREATE TABLE IF NOT EXISTS github_webhook_outbox (
 delivery_id TEXT PRIMARY KEY REFERENCES github_webhook_deliveries(delivery_id) ON DELETE CASCADE,
 event_name TEXT NOT NULL,
 repository TEXT,
 event_metadata TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending'
  CHECK(status IN ('pending','processing','dispatched','retry','acknowledged','dead_letter','ignored')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
 available_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 lease_until TEXT,
 last_error_code TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_github_webhook_outbox_due
 ON github_webhook_outbox(status, available_at, created_at);
CREATE INDEX IF NOT EXISTS idx_github_webhook_outbox_created
 ON github_webhook_outbox(created_at);
