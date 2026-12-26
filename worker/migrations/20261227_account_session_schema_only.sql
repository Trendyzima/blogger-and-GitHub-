-- Additive schema-only repair for the signed-in account bootstrap and web Google OAuth.
-- Deliberately contains no INSERT/UPDATE/DELETE/backfill statements: existing users,
-- member profiles, sessions, Blogger ownership and posts remain untouched.
CREATE TABLE IF NOT EXISTS google_oauth_transactions (
 state_hash TEXT PRIMARY KEY,
 encrypted_code_verifier TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_google_oauth_transactions_expiry
 ON google_oauth_transactions(expires_at);

CREATE TABLE IF NOT EXISTS testagram_email_identities(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 is_primary INTEGER NOT NULL DEFAULT 1 CHECK(is_primary IN (0,1)),
 verified_at TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'google_oidc',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_testagram_email_primary
 ON testagram_email_identities(user_id) WHERE is_primary=1;
CREATE INDEX IF NOT EXISTS idx_testagram_email_user
 ON testagram_email_identities(user_id,created_at);

CREATE TABLE IF NOT EXISTS testagram_media_identities(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 identity_key TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','provisioning')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS testagram_media_storage_destinations(
 id TEXT PRIMARY KEY,
 media_identity_id TEXT NOT NULL REFERENCES testagram_media_identities(id) ON DELETE CASCADE,
 provider TEXT NOT NULL DEFAULT 'blogger' CHECK(provider='blogger'),
 blog_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled','pending')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(media_identity_id,provider,blog_id)
);
CREATE INDEX IF NOT EXISTS idx_testagram_media_destinations_blog
 ON testagram_media_storage_destinations(blog_id,status);

CREATE TABLE IF NOT EXISTS testagram_profiles(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 handle TEXT NOT NULL COLLATE NOCASE UNIQUE
   CHECK(length(handle) BETWEEN 3 AND 24 AND handle NOT GLOB '*[^a-z0-9_]*'),
 bio TEXT NOT NULL DEFAULT '' CHECK(length(bio)<=280),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_testagram_profiles_handle
 ON testagram_profiles(handle COLLATE NOCASE);

CREATE VIEW IF NOT EXISTS testagram_member_profiles AS
SELECT u.id AS user_id,
       tp.handle AS username,
       tp.bio AS bio,
       sp.blogger_profile_url AS blogger_profile_url
FROM users u
LEFT JOIN testagram_profiles tp ON tp.user_id=u.id
LEFT JOIN social_profiles sp ON sp.user_id=u.id;
