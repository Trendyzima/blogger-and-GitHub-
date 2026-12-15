-- Preserve the member's explicit YouTube made-for-kids declaration with the upload job.
ALTER TABLE youtube_upload_jobs ADD COLUMN made_for_kids INTEGER NOT NULL DEFAULT 0 CHECK(made_for_kids IN (0,1));
