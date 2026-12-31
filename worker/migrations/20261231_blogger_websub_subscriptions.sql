CREATE TABLE IF NOT EXISTS blogger_websub_subscriptions (
  user_id TEXT NOT NULL,
  blog_id TEXT NOT NULL,
  topic_url TEXT,
  hub_url TEXT,
  subscription_state TEXT NOT NULL DEFAULT 'pending' CHECK(subscription_state IN ('pending','active','retry','expired','unsupported')),
  lease_expires_at TEXT,
  last_notification_at TEXT,
  wake_pending INTEGER NOT NULL DEFAULT 0 CHECK(wake_pending IN (0,1)),
  wake_sequence INTEGER NOT NULL DEFAULT 0 CHECK(wake_sequence >= 0),
  last_error_code TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, blog_id)
);
CREATE INDEX IF NOT EXISTS idx_blogger_websub_topic ON blogger_websub_subscriptions(topic_url, user_id, blog_id);
CREATE INDEX IF NOT EXISTS idx_blogger_websub_due
  ON blogger_websub_subscriptions(subscription_state, lease_expires_at, updated_at);

CREATE TABLE IF NOT EXISTS blogger_public_feed_revision (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO blogger_public_feed_revision(id, revision) VALUES(1, 0);
