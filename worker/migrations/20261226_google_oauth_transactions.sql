-- Web Google OAuth state is server-side, hashed, encrypted and single-use.
-- Rows expire after ten minutes; scheduled maintenance prunes expired rows and the callback consumes matching state exactly once.
CREATE TABLE IF NOT EXISTS google_oauth_transactions (
 state_hash TEXT PRIMARY KEY,
 encrypted_code_verifier TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_google_oauth_transactions_expiry ON google_oauth_transactions(expires_at);
