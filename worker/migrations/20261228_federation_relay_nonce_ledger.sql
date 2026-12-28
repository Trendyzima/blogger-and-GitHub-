-- Durable replay protection for signed Instabox federation-relay requests.
-- Only nonce hashes and short expiries are retained; raw nonces and request bodies are never stored.
CREATE TABLE IF NOT EXISTS federation_relay_request_nonces (
  nonce_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_relay_request_nonces_expiry
  ON federation_relay_request_nonces(expires_at);
