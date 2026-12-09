-- Universal Testagram identity: verified email identity plus independently managed Blogger media identity.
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
CREATE UNIQUE INDEX IF NOT EXISTS idx_testagram_email_primary ON testagram_email_identities(user_id) WHERE is_primary=1;
CREATE INDEX IF NOT EXISTS idx_testagram_email_user ON testagram_email_identities(user_id,created_at);
INSERT OR IGNORE INTO testagram_email_identities(id,user_id,email,is_primary,verified_at,source)
 SELECT 'eid_'||lower(hex(randomblob(16))),id,email,1,CURRENT_TIMESTAMP,'google_oidc'
 FROM users WHERE email_verified=1 AND email IS NOT NULL AND length(trim(email))>3;
CREATE TABLE IF NOT EXISTS testagram_media_identities(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 identity_key TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','provisioning')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO testagram_media_identities(id,user_id,identity_key,status)
 SELECT 'mid_'||id,id,'testagram:user:'||id,'active' FROM users;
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
CREATE INDEX IF NOT EXISTS idx_testagram_media_destinations_blog ON testagram_media_storage_destinations(blog_id,status);
