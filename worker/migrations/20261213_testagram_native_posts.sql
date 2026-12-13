-- Testagram-origin public posts. These are canonical in Testagram D1 and do not
-- require a Blogger account, Blogger blog, or Blogger media identity.
CREATE TABLE IF NOT EXISTS testagram_native_posts(
 id TEXT PRIMARY KEY,
 post_key TEXT NOT NULL UNIQUE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL DEFAULT '',
 content_html TEXT NOT NULL,
 labels_json TEXT NOT NULL DEFAULT '[]',
 status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','deleted')),
 visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','followers','private')),
 idempotency_key TEXT NOT NULL,
 payload_hash TEXT NOT NULL,
 published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_testagram_native_posts_public
 ON testagram_native_posts(status,visibility,published_at DESC,post_key);
CREATE INDEX IF NOT EXISTS idx_testagram_native_posts_owner
 ON testagram_native_posts(owner_id,published_at DESC);
