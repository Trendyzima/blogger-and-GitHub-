-- Attach only verified Blogger media assets to private messages.
-- Asset ownership is enforced by the composite foreign key; message visibility
-- is inherited from the authenticated conversation participant checks.
CREATE TABLE IF NOT EXISTS direct_message_media(
 message_id TEXT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
 media_asset_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 blog_id TEXT NOT NULL,
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 3),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(message_id,media_asset_id),
 FOREIGN KEY(owner_id,blog_id,media_asset_id) REFERENCES media_assets(owner_id,blog_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_direct_message_media_asset ON direct_message_media(media_asset_id,message_id);
CREATE INDEX IF NOT EXISTS idx_direct_message_media_message ON direct_message_media(message_id,position);
