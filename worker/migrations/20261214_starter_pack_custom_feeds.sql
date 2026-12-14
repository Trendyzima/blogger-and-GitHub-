CREATE TABLE IF NOT EXISTS starter_pack_feeds(
  pack_id TEXT NOT NULL REFERENCES starter_packs(id) ON DELETE CASCADE,
  feed_id TEXT NOT NULL REFERENCES custom_feeds(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 2),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(pack_id,feed_id)
);
CREATE INDEX IF NOT EXISTS idx_starter_pack_feeds_feed
  ON starter_pack_feeds(feed_id,pack_id);
