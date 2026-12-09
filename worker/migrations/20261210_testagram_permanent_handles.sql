-- Permanent Testagram identity is independent of Blogger authorization and profile URLs.
CREATE TABLE IF NOT EXISTS testagram_profiles(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 handle TEXT NOT NULL COLLATE NOCASE UNIQUE
   CHECK(length(handle) BETWEEN 3 AND 24 AND handle NOT GLOB '*[^a-z0-9_]*'),
 bio TEXT NOT NULL DEFAULT '' CHECK(length(bio)<=280),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Preserve existing valid usernames as handles. Legacy Blogger-derived names
-- containing unsupported punctuation receive a stable-looking generated handle.
INSERT OR IGNORE INTO testagram_profiles(user_id,handle,bio)
SELECT u.id,
 CASE
  WHEN p.username IS NOT NULL
   AND length(lower(p.username)) BETWEEN 3 AND 24
   AND lower(p.username) NOT GLOB '*[^a-z0-9_]*'
  THEN lower(p.username)
  ELSE 'member_'||lower(substr(hex(randomblob(8)),1,16))
 END,
 COALESCE(substr(p.bio,1,280),'')
FROM users u
LEFT JOIN social_profiles p ON p.user_id=u.id;

CREATE INDEX IF NOT EXISTS idx_testagram_profiles_handle ON testagram_profiles(handle COLLATE NOCASE);

-- Read model used by discovery/profile surfaces. Blogger identity remains optional.
CREATE VIEW IF NOT EXISTS testagram_member_profiles AS
SELECT u.id AS user_id,
       tp.handle AS username,
       tp.bio AS bio,
       sp.blogger_profile_url AS blogger_profile_url
FROM users u
LEFT JOIN testagram_profiles tp ON tp.user_id=u.id
LEFT JOIN social_profiles sp ON sp.user_id=u.id;
