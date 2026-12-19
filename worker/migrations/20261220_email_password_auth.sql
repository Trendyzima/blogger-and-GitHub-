-- Main-owned email/password authentication.
-- Passwords are PBKDF2 hashes only; verification and reset capabilities are stored as digests.
CREATE TABLE IF NOT EXISTS email_auth_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 310000,
  status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK(status IN ('pending_verification','active','disabled')),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_auth_credentials_status
  ON email_auth_credentials(status,updated_at);

CREATE TABLE IF NOT EXISTS email_auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify_email','password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  code_hash TEXT,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_email_auth_tokens_user_purpose
  ON email_auth_tokens(user_id,purpose,expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_auth_tokens_email_purpose
  ON email_auth_tokens(email,purpose,expires_at DESC);

CREATE TABLE IF NOT EXISTS email_auth_consents (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  terms_version TEXT NOT NULL,
  privacy_version TEXT NOT NULL,
  age_confirmed_at TEXT NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
