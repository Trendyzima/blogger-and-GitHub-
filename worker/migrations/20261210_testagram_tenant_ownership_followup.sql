-- Close the remaining ownership relationships left after the first tenant guard.
-- These checks are deliberately additive and run on every Worker release.

CREATE TRIGGER IF NOT EXISTS trg_media_storage_destinations_owner_insert
BEFORE INSERT ON testagram_media_storage_destinations
WHEN NOT EXISTS (
  SELECT 1
  FROM testagram_media_identities m
  JOIN connected_blogs b ON b.user_id = m.user_id
  WHERE m.id = NEW.media_identity_id
    AND b.blog_id = NEW.blog_id
)
BEGIN
  SELECT RAISE(ABORT, 'media_storage_destination_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_media_storage_destinations_owner_update
BEFORE UPDATE OF media_identity_id, blog_id ON testagram_media_storage_destinations
WHEN NOT EXISTS (
  SELECT 1
  FROM testagram_media_identities m
  JOIN connected_blogs b ON b.user_id = m.user_id
  WHERE m.id = NEW.media_identity_id
    AND b.blog_id = NEW.blog_id
)
BEGIN
  SELECT RAISE(ABORT, 'media_storage_destination_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_publish_requests_owner_insert
BEFORE INSERT ON publish_requests
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'publish_request_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_publish_requests_owner_update
BEFORE UPDATE OF owner_id, blog_id ON publish_requests
WHEN NOT EXISTS (
  SELECT 1 FROM connected_blogs b
  WHERE b.blog_id = NEW.blog_id AND b.user_id = NEW.owner_id
)
BEGIN
  SELECT RAISE(ABORT, 'publish_request_owner_mismatch');
END;

-- A public-post cache row must match both the owning member's connected blog
-- and the canonical Blogger-post ownership row.
CREATE TRIGGER IF NOT EXISTS trg_blogger_public_posts_canonical_owner_insert
BEFORE INSERT ON blogger_public_posts
WHEN NOT EXISTS (
  SELECT 1 FROM blogger_post_owners p
  WHERE p.post_key = NEW.post_key
    AND p.owner_id = NEW.owner_id
    AND p.blog_id = NEW.blog_id
    AND p.blogger_post_id = NEW.blogger_post_id
)
BEGIN
  SELECT RAISE(ABORT, 'blogger_public_post_canonical_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_blogger_public_posts_canonical_owner_update
BEFORE UPDATE OF post_key, owner_id, blog_id, blogger_post_id ON blogger_public_posts
WHEN NOT EXISTS (
  SELECT 1 FROM blogger_post_owners p
  WHERE p.post_key = NEW.post_key
    AND p.owner_id = NEW.owner_id
    AND p.blog_id = NEW.blog_id
    AND p.blogger_post_id = NEW.blogger_post_id
)
BEGIN
  SELECT RAISE(ABORT, 'blogger_public_post_canonical_owner_mismatch');
END;

-- The actor creating a quote-post edge must own the Testagram post being used
-- as the quote container; they cannot attach their identity to another user's post.
CREATE TRIGGER IF NOT EXISTS trg_quote_posts_actor_owner_insert
BEFORE INSERT ON quote_posts
WHEN NOT EXISTS (
  SELECT 1 FROM blogger_post_owners p
  WHERE p.post_key = NEW.quote_post_key AND p.owner_id = NEW.quoted_by
)
BEGIN
  SELECT RAISE(ABORT, 'quote_post_actor_owner_mismatch');
END;

CREATE TRIGGER IF NOT EXISTS trg_quote_posts_actor_owner_update
BEFORE UPDATE OF quote_post_key, quoted_by ON quote_posts
WHEN NOT EXISTS (
  SELECT 1 FROM blogger_post_owners p
  WHERE p.post_key = NEW.quote_post_key AND p.owner_id = NEW.quoted_by
)
BEGIN
  SELECT RAISE(ABORT, 'quote_post_actor_owner_mismatch');
END;
