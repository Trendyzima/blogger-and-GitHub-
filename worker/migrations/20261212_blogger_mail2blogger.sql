-- Secure in-app image ingestion through Blogger's documented Mail2Blogger feature.
-- Gmail send authorization is optional and separate from the Blogger publishing grant.
CREATE TABLE IF NOT EXISTS blogger_mail_credentials(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 encrypted_refresh_token TEXT NOT NULL,
 granted_scopes TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- The Mail2Blogger address can publish as the blog owner. Encrypt it at rest and never expose it through API responses.
CREATE TABLE IF NOT EXISTS blogger_mail2blogger_settings(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 encrypted_email_address TEXT NOT NULL,
 draft_mode_confirmed_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,blog_id)
);
-- Track the ingestion path and Gmail delivery receipt without storing message bytes.
ALTER TABLE media_upload_jobs ADD COLUMN ingestion_method TEXT NOT NULL DEFAULT 'blogger_editor' CHECK(ingestion_method IN ('blogger_editor','mail2blogger'));
ALTER TABLE media_upload_jobs ADD COLUMN provider_message_id TEXT;
