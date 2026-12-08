-- Adds a Testagram-owned public avatar without overwriting the Google sign-in avatar.
CREATE TABLE IF NOT EXISTS member_profile_branding (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  avatar_url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
