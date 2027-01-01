-- Revocation ledger for signed session families, including credentials issued before
-- durable per-session storage was enabled. A session-family key revokes access and refresh tokens together.
CREATE TABLE IF NOT EXISTS auth_session_revocations (
  revocation_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_session_revocations_expiry
  ON auth_session_revocations(expires_at);
