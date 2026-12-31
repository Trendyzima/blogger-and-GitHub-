-- Durable public-feed generation. Every mutation that can change public feed
-- membership or representation advances one monotonic revision in the same D1
-- transaction as its source-row mutation. No credentials or payloads are stored.
CREATE TABLE IF NOT EXISTS blogger_public_feed_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO blogger_public_feed_revision(id, revision, updated_at)
VALUES (1, 1, CURRENT_TIMESTAMP);

CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blogger_insert
AFTER INSERT ON blogger_public_posts BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blogger_update
AFTER UPDATE OF post_key,owner_id,blog_id,title,content_html,labels_json,published_at,source_updated_at,thumbnail_url,has_video ON blogger_public_posts
WHEN OLD.post_key IS NOT NEW.post_key OR OLD.owner_id IS NOT NEW.owner_id OR OLD.blog_id IS NOT NEW.blog_id
 OR OLD.title IS NOT NEW.title OR OLD.content_html IS NOT NEW.content_html OR OLD.labels_json IS NOT NEW.labels_json
 OR OLD.published_at IS NOT NEW.published_at OR OLD.source_updated_at IS NOT NEW.source_updated_at
 OR OLD.thumbnail_url IS NOT NEW.thumbnail_url OR OLD.has_video IS NOT NEW.has_video
BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blogger_delete
AFTER DELETE ON blogger_public_posts BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_native_insert
AFTER INSERT ON testagram_native_posts WHEN NEW.status='published' BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_native_update
AFTER UPDATE OF post_key,owner_id,title,content_html,labels_json,published_at,status ON testagram_native_posts
WHEN OLD.post_key IS NOT NEW.post_key OR OLD.owner_id IS NOT NEW.owner_id OR OLD.title IS NOT NEW.title
 OR OLD.content_html IS NOT NEW.content_html OR OLD.labels_json IS NOT NEW.labels_json
 OR OLD.published_at IS NOT NEW.published_at OR OLD.status IS NOT NEW.status
BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_native_delete
AFTER DELETE ON testagram_native_posts WHEN OLD.status='published' BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_youtube_insert
AFTER INSERT ON youtube_public_videos BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_youtube_update
AFTER UPDATE OF canonical_url,owner_id,title,description,published_at,thumbnail_url,privacy_status,embeddable,is_testagram_upload,excluded_at,metadata_refreshed_at ON youtube_public_videos
WHEN OLD.canonical_url IS NOT NEW.canonical_url OR OLD.owner_id IS NOT NEW.owner_id OR OLD.title IS NOT NEW.title
 OR OLD.description IS NOT NEW.description OR OLD.published_at IS NOT NEW.published_at
 OR OLD.thumbnail_url IS NOT NEW.thumbnail_url OR OLD.privacy_status IS NOT NEW.privacy_status
 OR OLD.embeddable IS NOT NEW.embeddable OR OLD.is_testagram_upload IS NOT NEW.is_testagram_upload
 OR OLD.excluded_at IS NOT NEW.excluded_at OR OLD.metadata_refreshed_at IS NOT NEW.metadata_refreshed_at
BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_youtube_delete
AFTER DELETE ON youtube_public_videos BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blog_connect
AFTER INSERT ON connected_blogs BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blog_update
AFTER UPDATE OF blog_id,user_id,role ON connected_blogs
WHEN OLD.blog_id IS NOT NEW.blog_id OR OLD.user_id IS NOT NEW.user_id OR OLD.role IS NOT NEW.role
BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blog_disconnect
AFTER DELETE ON connected_blogs BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_privacy_insert
AFTER INSERT ON member_profile_controls BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_privacy_update
AFTER UPDATE OF is_private ON member_profile_controls
WHEN OLD.is_private IS NOT NEW.is_private BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_privacy_delete
AFTER DELETE ON member_profile_controls BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_author_update
AFTER UPDATE OF display_name,avatar_url ON users
WHEN OLD.display_name IS NOT NEW.display_name OR OLD.avatar_url IS NOT NEW.avatar_url BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_branding_insert
AFTER INSERT ON member_profile_branding BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_branding_update
AFTER UPDATE OF avatar_url ON member_profile_branding
WHEN OLD.avatar_url IS NOT NEW.avatar_url BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_branding_delete
AFTER DELETE ON member_profile_branding BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_profile_update
AFTER UPDATE OF handle,bio ON testagram_profiles
WHEN OLD.handle IS NOT NEW.handle OR OLD.bio IS NOT NEW.bio BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_social_profile_update
AFTER UPDATE OF blogger_profile_url ON social_profiles
WHEN OLD.blogger_profile_url IS NOT NEW.blogger_profile_url BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
