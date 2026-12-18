PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS mobile_blogger_oauth_transactions (
 state_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 encrypted_code_verifier TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mobile_blogger_oauth_user ON mobile_blogger_oauth_transactions(user_id,expires_at);
