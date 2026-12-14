-- Account-owned Social Desk workspace. Version is an optimistic concurrency token.
CREATE TABLE IF NOT EXISTS user_social_desk_layouts(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 columns_json TEXT NOT NULL DEFAULT '[]' CHECK(length(columns_json)<=8192),
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
