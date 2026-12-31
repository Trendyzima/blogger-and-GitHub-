-- Durable public-feed generation. Privacy and ownership revocations advance a
-- monotonic revision inside the source mutation transaction. Content ingestion
-- advances it once per bounded batch in Main to avoid per-post D1 write amplification.
-- No credentials or payloads are stored.
CREATE TABLE IF NOT EXISTS blogger_public_feed_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO blogger_public_feed_revision(id, revision, updated_at)
VALUES (1, 1, CURRENT_TIMESTAMP);

-- Content ingestion advances the generation once per successful bounded batch in
-- Main, avoiding one extra D1 row write for every post in a large Blogger crawl.

CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blog_connect
AFTER INSERT ON connected_blogs BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_blog_update
AFTER UPDATE OF blog_id,user_id,role,name,url ON connected_blogs
WHEN OLD.blog_id IS NOT NEW.blog_id OR OLD.user_id IS NOT NEW.user_id OR OLD.role IS NOT NEW.role
 OR OLD.name IS NOT NEW.name OR OLD.url IS NOT NEW.url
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
-- YouTube bulk ingestion and user exclusion use bounded Main-side D1 batches
-- to advance the generation once per operation, not once per video row.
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
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_profile_insert
AFTER INSERT ON testagram_profiles BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_profile_delete
AFTER DELETE ON testagram_profiles BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_social_profile_insert
AFTER INSERT ON social_profiles BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_social_profile_delete
AFTER DELETE ON social_profiles BEGIN
  UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;

-- Native post mutations are lower-volume than Blogger ingestion and must be
-- coupled to generation advancement in the same SQLite/D1 statement transaction.
-- INSERT OR IGNORE replays do not fire this trigger, so idempotent retries do not
-- churn the generation.
-- Native inserts advance the generation in the same Main D1 batch as the insert.
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_native_update
AFTER UPDATE OF post_key,owner_id,title,content_html,labels_json,published_at,status ON testagram_native_posts
WHEN OLD.post_key IS NOT NEW.post_key OR OLD.title IS NOT NEW.title
 OR OLD.content_html IS NOT NEW.content_html OR OLD.labels_json IS NOT NEW.labels_json
 OR OLD.published_at IS NOT NEW.published_at OR OLD.status IS NOT NEW.status OR OLD.owner_id IS NOT NEW.owner_id
BEGIN
  UPDATE blogger_public_feed_revision
  SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_native_delete
AFTER DELETE ON testagram_native_posts WHEN OLD.status='published' BEGIN
  UPDATE blogger_public_feed_revision
  SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;

-- YouTube public-feed membership and representation changes are transactional too.
-- Ignore metadata-only refresh timestamps to avoid needless generation churn.
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_youtube_insert
AFTER INSERT ON youtube_public_videos BEGIN
  UPDATE blogger_public_feed_revision
  SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_youtube_update
AFTER UPDATE OF owner_id,channel_id,canonical_url,title,description,channel_title,published_at,thumbnail_url,privacy_status,embeddable,made_for_kids,is_testagram_upload,excluded_at ON youtube_public_videos
WHEN OLD.owner_id IS NOT NEW.owner_id OR OLD.channel_id IS NOT NEW.channel_id
 OR OLD.canonical_url IS NOT NEW.canonical_url OR OLD.title IS NOT NEW.title
 OR OLD.description IS NOT NEW.description OR OLD.channel_title IS NOT NEW.channel_title
 OR OLD.published_at IS NOT NEW.published_at OR OLD.thumbnail_url IS NOT NEW.thumbnail_url
 OR OLD.privacy_status IS NOT NEW.privacy_status OR OLD.embeddable IS NOT NEW.embeddable
 OR OLD.made_for_kids IS NOT NEW.made_for_kids OR OLD.is_testagram_upload IS NOT NEW.is_testagram_upload
 OR OLD.excluded_at IS NOT NEW.excluded_at
BEGIN
  UPDATE blogger_public_feed_revision
  SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS trg_public_feed_gen_youtube_delete
AFTER DELETE ON youtube_public_videos BEGIN
  UPDATE blogger_public_feed_revision
  SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
