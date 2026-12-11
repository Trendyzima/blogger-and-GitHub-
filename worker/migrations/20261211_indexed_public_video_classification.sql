-- Persist video classification at ingestion so public Reels queries never scan HTML.
ALTER TABLE blogger_public_posts ADD COLUMN has_video INTEGER NOT NULL DEFAULT 0 CHECK(has_video IN (0,1));
-- One-time compatibility backfill for rows already present before the indexed classifier.
UPDATE blogger_public_posts
SET has_video=CASE WHEN
 lower(content_html) LIKE '%<video%' OR
 lower(content_html) LIKE '%<source%' AND (lower(content_html) LIKE '%.mp4%' OR lower(content_html) LIKE '%.webm%' OR lower(content_html) LIKE '%.ogg%') OR
 lower(content_html) LIKE '%youtube.com%' OR lower(content_html) LIKE '%youtube-nocookie.com%' OR
 lower(content_html) LIKE '%youtu.be/%' OR lower(content_html) LIKE '%vimeo.com/%' OR
 lower(content_html) LIKE '%blogger.com/video.g%' OR
 lower(content_html) LIKE '%.mp4%' OR lower(content_html) LIKE '%.m4v%' OR
 lower(content_html) LIKE '%.webm%' OR lower(content_html) LIKE '%.ogv%' OR lower(content_html) LIKE '%.ogg%'
 THEN 1 ELSE 0 END;
CREATE INDEX IF NOT EXISTS idx_blogger_public_posts_video_feed ON blogger_public_posts(has_video,published_at DESC,post_key);
