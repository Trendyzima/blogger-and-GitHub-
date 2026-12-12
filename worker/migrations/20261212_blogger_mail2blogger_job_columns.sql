-- Extend existing upload jobs with the Mail2Blogger delivery path and Gmail receipt.
ALTER TABLE media_upload_jobs ADD COLUMN ingestion_method TEXT NOT NULL DEFAULT 'blogger_editor' CHECK(ingestion_method IN ('blogger_editor','mail2blogger'));
ALTER TABLE media_upload_jobs ADD COLUMN provider_message_id TEXT;
