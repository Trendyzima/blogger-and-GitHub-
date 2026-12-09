-- Persist the optional Blogger connection/onboarding state independently of Google sign-in.
CREATE TABLE IF NOT EXISTS blogger_onboarding (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'authorization_required'
  CHECK(status IN ('authorization_required','connected','blogger_setup_required','discovery_error')),
 last_error_code TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Preserve existing linked blogs and their existing Blogger refresh-token grants.
INSERT OR IGNORE INTO blogger_onboarding(user_id,status)
SELECT u.id,
 CASE WHEN EXISTS(SELECT 1 FROM connected_blogs b WHERE b.user_id=u.id)
      THEN 'connected' ELSE 'authorization_required' END
FROM users u
WHERE EXISTS(SELECT 1 FROM oauth_credentials c WHERE c.user_id=u.id);
