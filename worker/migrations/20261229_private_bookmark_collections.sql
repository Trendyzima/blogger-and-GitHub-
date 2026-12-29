-- Private saved-post collections. Collections organize existing bookmarks;
-- deleting a collection never deletes the underlying saved_posts records.
CREATE TABLE IF NOT EXISTS saved_post_collections (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= 280),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility = 'private'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner_id, name),
  UNIQUE(id, owner_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_post_collections_owner_updated
  ON saved_post_collections(owner_id, updated_at DESC, id);

CREATE TABLE IF NOT EXISTS saved_post_collection_items (
  collection_id TEXT NOT NULL REFERENCES saved_post_collections(id) ON DELETE CASCADE,
  post_key TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 280),
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(collection_id, post_key)
);

CREATE INDEX IF NOT EXISTS idx_saved_post_collection_items_order
  ON saved_post_collection_items(collection_id, added_at DESC, post_key DESC);
