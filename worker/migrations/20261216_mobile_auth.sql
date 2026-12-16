-- Main-owned mobile OAuth handoff and revocable, rotating Testagram sessions.
-- Access tokens are short-lived and hashed at rest. Refresh tokens are single-use;
-- consumed token rows are retained so replay can revoke the entire device session.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS mobile_auth_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_challenge TEXT NOT NULL,
  redirect_uri TEXT NOT NULL CHECK(redirect_uri = 'testagram://oauth/callback'),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mobile_auth_codes_expiry ON mobile_auth_codes(expires_at);

CREATE TABLE IF NOT EXISTS mobile_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token_hash TEXT NOT NULL UNIQUE,
  access_expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_mobile_sessions_user ON mobile_sessions(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mobile_sessions_access_expiry ON mobile_sessions(access_expires_at);

CREATE TABLE IF NOT EXISTS mobile_refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES mobile_sessions(session_id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  consumed_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_mobile_refresh_session ON mobile_refresh_tokens(session_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mobile_refresh_expiry ON mobile_refresh_tokens(expires_at);
