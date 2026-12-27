-- Narrow, additive repair for the two missing production account-session contracts.
-- Deliberately creates empty tables only: no existing users, sessions, Blogger grants,
-- ownership records, posts, or account rows are read, backfilled, updated, or deleted.
CREATE TABLE IF NOT EXISTS blogger_onboarding (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'authorization_required'
    CHECK(status IN ('authorization_required','connected','blogger_setup_required','discovery_error')),
  last_error_code TEXT,
  google_email TEXT,
  google_identity_verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS google_oauth_transactions (
  state_hash TEXT PRIMARY KEY,
  encrypted_code_verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_google_oauth_transactions_expiry
  ON google_oauth_transactions(expires_at);
