-- Enforce tenant ownership relationships in D1, not only in request handlers.
-- Additive and safe for existing schemas. Existing rows are audited separately
-- by the deployment verification step before the Worker is released.

CREATE UNIQUE INDEX IF NOT EXISTS idx_connected_blogs_blog_owner
  ON connected_blogs(blog_id, user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_testagram_media_identity_id_owner
  ON testagram_media_identities(id, user_id);

-- A media asset must always belong to the same member who owns its Blogger blog.
CREATE TRIGGER IF NOT EXISTS trg_media_assets_owner_insert
BEFORE INSERT ON media_assets
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'media_asset_blog_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_media_assets_owner_update
BEFORE UPDATE OF owner_id, blog_id ON media_assets
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'media_asset_blog_owner_mismatch');
END;

-- Upload job owner, media identity and Blogger destination must resolve to one
-- and the same authenticated Testagram member.
CREATE TRIGGER IF NOT EXISTS trg_media_upload_jobs_owner_insert
BEFORE INSERT ON media_upload_jobs
WHEN NOT EXISTS (
  SELECT 1
  FROM connected_blogs b
  JOIN testagram_media_identities m ON m.user_id = b.user_id
  WHERE b.blog_id = NEW.blog_id
    AND b.user_id = NEW.owner_id
    AND m.id = NEW.media_identity_id
    AND m.user_id = NEW.owner_id
)
OR (
  NEW.media_asset_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM media_assets a
    WHERE a.id = NEW.media_asset_id
      AND a.owner_id = NEW.owner_id
      AND a.blog_id = NEW.blog_id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'media_upload_job_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_media_upload_jobs_owner_update
BEFORE UPDATE OF owner_id, media_identity_id, blog_id, media_asset_id ON media_upload_jobs
WHEN NOT EXISTS (
  SELECT 1
  FROM connected_blogs b
  JOIN testagram_media_identities m ON m.user_id = b.user_id
  WHERE b.blog_id = NEW.blog_id
    AND b.user_id = NEW.owner_id
    AND m.id = NEW.media_identity_id
    AND m.user_id = NEW.owner_id
)
OR (
  NEW.media_asset_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM media_assets a
    WHERE a.id = NEW.media_asset_id
      AND a.owner_id = NEW.owner_id
      AND a.blog_id = NEW.blog_id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'media_upload_job_owner_mismatch');
END;

-- Blogger post ownership mirrors must not associate a member with another
-- member's connected blog.
CREATE TRIGGER IF NOT EXISTS trg_blogger_post_owners_owner_insert
BEFORE INSERT ON blogger_post_owners
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'blogger_post_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_blogger_post_owners_owner_update
BEFORE UPDATE OF owner_id, blog_id ON blogger_post_owners
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'blogger_post_owner_mismatch');
END;

-- Public post metadata must have the same owner as the linked Blogger blog.
CREATE TRIGGER IF NOT EXISTS trg_blogger_public_posts_owner_insert
BEFORE INSERT ON blogger_public_posts
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'blogger_public_post_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_blogger_public_posts_owner_update
BEFORE UPDATE OF owner_id, blog_id ON blogger_public_posts
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'blogger_public_post_owner_mismatch');
END;

-- Audit query used by CI/release verification. It must return zero rows.
SELECT 'media_assets_owner_mismatch' AS violation, COUNT(*) AS count
FROM media_assets a
LEFT JOIN connected_blogs b ON b.blog_id = a.blog_id AND b.user_id = a.owner_id
WHERE b.blog_id IS NULL
UNION ALL
SELECT 'media_upload_jobs_owner_mismatch', COUNT(*)
FROM media_upload_jobs j
LEFT JOIN connected_blogs b ON b.blog_id = j.blog_id AND b.user_id = j.owner_id
LEFT JOIN testagram_media_identities m ON m.id = j.media_identity_id AND m.user_id = j.owner_id
LEFT JOIN media_assets a ON a.id = j.media_asset_id AND a.owner_id = j.owner_id AND a.blog_id = j.blog_id
WHERE b.blog_id IS NULL OR m.id IS NULL OR (j.media_asset_id IS NOT NULL AND a.id IS NULL)
UNION ALL
SELECT 'blogger_post_owners_owner_mismatch', COUNT(*)
FROM blogger_post_owners p
LEFT JOIN connected_blogs b ON b.blog_id = p.blog_id AND b.user_id = p.owner_id
WHERE b.blog_id IS NULL
UNION ALL
SELECT 'blogger_public_posts_owner_mismatch', COUNT(*)
FROM blogger_public_posts p
LEFT JOIN connected_blogs b ON b.blog_id = p.blog_id AND b.user_id = p.owner_id
WHERE b.blog_id IS NULL;
