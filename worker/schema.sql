PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL, email_verified INTEGER NOT NULL DEFAULT 0, display_name TEXT NOT NULL, avatar_url TEXT, locale TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS testagram_email_identities(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 is_primary INTEGER NOT NULL DEFAULT 1 CHECK(is_primary IN (0,1)),
 verified_at TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'google_oidc',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_testagram_email_primary ON testagram_email_identities(user_id) WHERE is_primary=1;
CREATE INDEX IF NOT EXISTS idx_testagram_email_user ON testagram_email_identities(user_id,created_at);
CREATE TABLE IF NOT EXISTS testagram_media_identities(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 identity_key TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','provisioning')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS testagram_media_storage_destinations(
 id TEXT PRIMARY KEY,
 media_identity_id TEXT NOT NULL REFERENCES testagram_media_identities(id) ON DELETE CASCADE,
 provider TEXT NOT NULL DEFAULT 'blogger' CHECK(provider='blogger'),
 blog_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled','pending')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(media_identity_id,provider,blog_id)
);
CREATE INDEX IF NOT EXISTS idx_testagram_media_destinations_blog ON testagram_media_storage_destinations(blog_id,status);

CREATE TABLE IF NOT EXISTS connected_blogs(blog_id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,url TEXT NOT NULL,role TEXT,connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS oauth_credentials(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,encrypted_refresh_token TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
-- Optional Gmail send grant used only to deliver images to the member's own Blogger Mail2Blogger address.
CREATE TABLE IF NOT EXISTS blogger_mail_credentials(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 encrypted_refresh_token TEXT NOT NULL,
 granted_scopes TEXT NOT NULL DEFAULT '',
 google_sub TEXT,
 google_email TEXT,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- The Mail2Blogger address is a posting secret. Store only authenticated encryption, never return it to clients.
CREATE TABLE IF NOT EXISTS blogger_mail2blogger_settings(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 encrypted_email_address TEXT NOT NULL,
 draft_mode_confirmed_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,blog_id)
);
CREATE TABLE IF NOT EXISTS blogger_onboarding(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'authorization_required' CHECK(status IN ('authorization_required','connected','blogger_setup_required','discovery_error')),last_error_code TEXT,google_identity_verified_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(id_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS auth_session_revocations(revocation_key TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL,revoked_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_auth_session_revocations_expiry ON auth_session_revocations(expires_at);
CREATE TABLE IF NOT EXISTS follows(follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(follower_id,followed_id),CHECK(follower_id<>followed_id));
CREATE TABLE IF NOT EXISTS reactions(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_key TEXT NOT NULL,reaction TEXT NOT NULL DEFAULT 'like',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,post_key));
CREATE TABLE IF NOT EXISTS reposts(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_key TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,post_key));
CREATE INDEX IF NOT EXISTS idx_reactions_post ON reactions(post_key,reaction);

CREATE INDEX IF NOT EXISTS idx_reposts_post ON reposts(post_key,created_at DESC);
CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,kind TEXT NOT NULL,entity_key TEXT,read_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,target_type TEXT NOT NULL,target_key TEXT NOT NULL,reason TEXT NOT NULL,details TEXT,status TEXT NOT NULL DEFAULT 'open',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_follows_followed ON follows(followed_id);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id,read_at,created_at DESC);
CREATE TABLE IF NOT EXISTS notification_events(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,kind TEXT NOT NULL,entity_key TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_notification_events_user ON notification_events(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS notification_aggregates(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,entity_key TEXT NOT NULL,actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,event_count INTEGER NOT NULL DEFAULT 1,bucket_start INTEGER NOT NULL,read_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,kind,entity_key,bucket_start));
CREATE INDEX IF NOT EXISTS idx_notification_aggregates_user ON notification_aggregates(user_id,read_at,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status,created_at DESC);

-- Flixnet social layer: Blogger remains canonical for posts and author identity.
CREATE TABLE IF NOT EXISTS social_profiles(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,blogger_profile_url TEXT NOT NULL UNIQUE,username TEXT NOT NULL UNIQUE,bio TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
-- Canonical public Testagram identity; independent from Blogger profile URLs.
CREATE TABLE IF NOT EXISTS testagram_profiles(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 handle TEXT NOT NULL COLLATE NOCASE UNIQUE
   CHECK(length(handle) BETWEEN 3 AND 24 AND handle NOT GLOB '*[^a-z0-9_]*'),
 bio TEXT NOT NULL DEFAULT '' CHECK(length(bio)<=280),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_testagram_profiles_handle ON testagram_profiles(handle COLLATE NOCASE);
CREATE VIEW IF NOT EXISTS testagram_member_profiles AS
SELECT u.id AS user_id,tp.handle AS username,tp.bio AS bio,sp.blogger_profile_url AS blogger_profile_url
FROM users u
LEFT JOIN testagram_profiles tp ON tp.user_id=u.id
LEFT JOIN social_profiles sp ON sp.user_id=u.id;

CREATE TABLE IF NOT EXISTS profile_follows(follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,profile_url TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(follower_id,profile_url));
CREATE INDEX IF NOT EXISTS idx_profile_follows_target ON profile_follows(profile_url,created_at DESC);
CREATE TABLE IF NOT EXISTS social_comments(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_key TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'visible',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_social_comments_post ON social_comments(post_key,status,created_at DESC);

-- Read-only mirror of native Blogger comments. Never merges identities into social_comments.
-- Per-post reconciliation lease: comments page views must not fan out to Blogger.
CREATE TABLE IF NOT EXISTS blogger_comment_sync_state(
 post_key TEXT PRIMARY KEY,
 last_attempt_at INTEGER NOT NULL DEFAULT 0,
 last_success_at INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'never',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_blogger_comment_sync_attempt ON blogger_comment_sync_state(last_attempt_at);
CREATE TABLE IF NOT EXISTS blogger_native_comments(
 source_id TEXT PRIMARY KEY,
 blog_id TEXT NOT NULL,
 blogger_post_id TEXT NOT NULL,
 post_key TEXT NOT NULL,
 blogger_comment_id TEXT NOT NULL,
 parent_comment_id TEXT,
 author_id TEXT,
 author_name TEXT NOT NULL DEFAULT 'Blogger reader',
 author_url TEXT,
 body_text TEXT NOT NULL,
 published_at TEXT,
 updated_at TEXT,
 source_status TEXT NOT NULL DEFAULT 'published',
 last_seen_token TEXT NOT NULL,
 imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(blog_id,blogger_post_id,blogger_comment_id)
);
CREATE INDEX IF NOT EXISTS idx_blogger_native_comments_post ON blogger_native_comments(post_key,source_status,published_at DESC);
CREATE TABLE IF NOT EXISTS direct_messages(id TEXT PRIMARY KEY,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body TEXT NOT NULL,read_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK(sender_id<>recipient_id));
CREATE INDEX IF NOT EXISTS idx_direct_messages_thread ON direct_messages(sender_id,recipient_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_direct_messages_inbox ON direct_messages(recipient_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_direct_messages_unread ON direct_messages(recipient_id,read_at,created_at DESC);
CREATE TABLE IF NOT EXISTS user_blocks(blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(blocker_id,blocked_id),CHECK(blocker_id<>blocked_id));

CREATE TABLE IF NOT EXISTS social_pages(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,description TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT 'Community',avatar_url TEXT,cover_url TEXT,status TEXT NOT NULL DEFAULT 'active',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS page_members(page_id TEXT NOT NULL REFERENCES social_pages(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,role TEXT NOT NULL DEFAULT 'editor',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(page_id,user_id));
CREATE INDEX IF NOT EXISTS idx_page_members_role ON page_members(page_id,role,created_at);
CREATE TABLE IF NOT EXISTS page_team_audit(
 id TEXT PRIMARY KEY,
 page_id TEXT NOT NULL REFERENCES social_pages(id) ON DELETE CASCADE,
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 target_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 action TEXT NOT NULL CHECK(action IN ('member_added','role_changed','member_removed')),
 previous_role TEXT,
 next_role TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS page_follows(page_id TEXT NOT NULL REFERENCES social_pages(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(page_id,user_id));
CREATE INDEX IF NOT EXISTS idx_page_follows_page ON page_follows(page_id,created_at DESC);

-- Flixnet communities and Quora-style knowledge exchange.
CREATE TABLE IF NOT EXISTS communities(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 slug TEXT NOT NULL UNIQUE,
 description TEXT NOT NULL DEFAULT '',
 topic TEXT NOT NULL DEFAULT 'General',
 privacy TEXT NOT NULL DEFAULT 'public',
 status TEXT NOT NULL DEFAULT 'active',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS community_members(
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role TEXT NOT NULL DEFAULT 'member',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(community_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_members_user ON community_members(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS community_posts(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_posts_feed ON community_posts(community_id,created_at DESC);

-- Community posts reference verified media assets; the shared media library owns storage.
CREATE TABLE IF NOT EXISTS community_post_media(
 post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
 media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 3),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(post_id,media_asset_id)
);
CREATE INDEX IF NOT EXISTS idx_community_post_media_asset ON community_post_media(media_asset_id);

CREATE TABLE IF NOT EXISTS questions(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 body TEXT NOT NULL DEFAULT '',
 topics TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'open',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_questions_feed ON questions(status,created_at DESC);
CREATE TABLE IF NOT EXISTS answers(
 id TEXT PRIMARY KEY,
 question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'visible',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_answers_question ON answers(question_id,status,created_at ASC);
CREATE TABLE IF NOT EXISTS answer_citations (
 id TEXT PRIMARY KEY,
 answer_id TEXT NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
 submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 url TEXT NOT NULL CHECK(length(url) BETWEEN 8 AND 2048),
 title TEXT NOT NULL DEFAULT '' CHECK(length(title)<=180),
 source_name TEXT NOT NULL DEFAULT '' CHECK(length(source_name)<=120),
 excerpt TEXT NOT NULL DEFAULT '' CHECK(length(excerpt)<=600),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(answer_id,url)
);
CREATE INDEX IF NOT EXISTS idx_answer_citations_answer_created ON answer_citations(answer_id,created_at ASC);
CREATE TABLE IF NOT EXISTS answer_votes(
 answer_id TEXT NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 value INTEGER NOT NULL CHECK(value IN (-1,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(answer_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_answer_votes_answer ON answer_votes(answer_id,value);

CREATE TABLE IF NOT EXISTS question_follows(question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(question_id,user_id));
CREATE INDEX IF NOT EXISTS idx_question_follows_user ON question_follows(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS accepted_answers(question_id TEXT PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,answer_id TEXT NOT NULL UNIQUE REFERENCES answers(id) ON DELETE CASCADE,accepted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS user_saved_searches (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 60),
  query TEXT NOT NULL CHECK(length(query) BETWEEN 2 AND 240),
  query_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, query_key)
);
CREATE INDEX IF NOT EXISTS idx_user_saved_searches_user_updated
  ON user_saved_searches(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS saved_posts(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_key TEXT NOT NULL,saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,post_key));
CREATE TABLE IF NOT EXISTS saved_post_collections (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=280),visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility='private'),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(owner_id,name),UNIQUE(id,owner_id));
CREATE INDEX IF NOT EXISTS idx_saved_post_collections_owner_updated ON saved_post_collections(owner_id,updated_at DESC,id);
CREATE TABLE IF NOT EXISTS saved_post_collection_items (collection_id TEXT NOT NULL REFERENCES saved_post_collections(id) ON DELETE CASCADE,post_key TEXT NOT NULL,tags_json TEXT NOT NULL DEFAULT '[]',note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=280),added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(collection_id,post_key));
CREATE INDEX IF NOT EXISTS idx_saved_post_collection_items_order ON saved_post_collection_items(collection_id,added_at DESC,post_key DESC);
CREATE INDEX IF NOT EXISTS idx_saved_posts_user ON saved_posts(user_id,saved_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_posts_post ON saved_posts(post_key,saved_at DESC);
CREATE TABLE IF NOT EXISTS feed_engagement_versions(
 post_key TEXT PRIMARY KEY,
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS followed_topics(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,topic_key TEXT NOT NULL,topic_name TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,topic_key));
CREATE INDEX IF NOT EXISTS idx_followed_topics_user ON followed_topics(user_id,created_at DESC);

-- Member-created, shareable discovery feeds. Rules are validated by the Worker and applied
-- to canonical Blogger feed entries by the client; D1 stores definitions and subscriptions.
CREATE TABLE IF NOT EXISTS custom_feeds(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 3 AND 48),
 description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=240),
 rules_json TEXT NOT NULL DEFAULT '{}',
 visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','private')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_custom_feeds_public ON custom_feeds(visibility,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_custom_feeds_owner ON custom_feeds(owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS custom_feed_follows(
 feed_id TEXT NOT NULL REFERENCES custom_feeds(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(feed_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_custom_feed_follows_user ON custom_feed_follows(user_id,created_at DESC);

-- Per-member feed arrangement. This is presentation preference only; feed definitions
-- and visibility remain authoritative in custom_feeds/custom_feed_follows.
CREATE TABLE IF NOT EXISTS user_feed_preferences(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 pinned_feed_ids_json TEXT NOT NULL DEFAULT '[]',
 default_feed_id TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Account-owned Social Desk workspace. Version is an optimistic concurrency token.
CREATE TABLE IF NOT EXISTS user_social_desk_layouts(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 columns_json TEXT NOT NULL DEFAULT '[]' CHECK(length(columns_json)<=8192),
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Account-scoped feed learning; explicit feedback persists while reading signals expire individually.
CREATE TABLE IF NOT EXISTS user_feed_learning(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 not_interested_ids_json TEXT NOT NULL DEFAULT '[]',
 preferred_media_json TEXT NOT NULL DEFAULT '[]',
 reading_signals_json TEXT NOT NULL DEFAULT '{}',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Shared public-content semantic annotations; never stores member-specific interests.
CREATE TABLE IF NOT EXISTS feed_topic_annotations(
 cache_key TEXT PRIMARY KEY,
 topics_json TEXT NOT NULL DEFAULT '[]',
 expires_at TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_feed_topic_annotations_expiry ON feed_topic_annotations(expires_at);


-- Blogger is the canonical media store; D1 stores metadata and ownership only.
CREATE TABLE IF NOT EXISTS media_assets(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 media_url TEXT NOT NULL,
 filename TEXT NOT NULL DEFAULT '',
 mime_type TEXT NOT NULL,
 bytes INTEGER,
 alt_text TEXT NOT NULL DEFAULT '',
 width INTEGER,
 height INTEGER,
 duration_seconds REAL,
 storage_provider TEXT NOT NULL DEFAULT 'blogger' CHECK(storage_provider='blogger'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,blog_id,media_url)
);
CREATE INDEX IF NOT EXISTS idx_media_assets_owner ON media_assets(owner_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_assets_blog ON media_assets(blog_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_assets_owner_blog_id ON media_assets(owner_id,blog_id,id);

-- Ephemeral Stories: metadata and engagement only. Media bytes stay on Blogger.
CREATE TABLE IF NOT EXISTS stories (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL DEFAULT '' CHECK(length(body) <= 2000),
 media_asset_id TEXT REFERENCES media_assets(id) ON DELETE CASCADE,
 audience TEXT NOT NULL DEFAULT 'public' CHECK(audience IN ('public','followers')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','removed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT NOT NULL,
 CHECK(length(body) > 0 OR media_asset_id IS NOT NULL),
 CHECK(audience = 'public' OR media_asset_id IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_stories_active_expiry ON stories(status,expires_at,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_owner_expiry ON stories(user_id,status,expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_media_asset ON stories(media_asset_id) WHERE media_asset_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS story_views (
 story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
 viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(story_id,viewer_id)
);
CREATE INDEX IF NOT EXISTS idx_story_views_story ON story_views(story_id,viewed_at DESC);
CREATE TABLE IF NOT EXISTS story_reactions (
 story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction TEXT NOT NULL CHECK(reaction IN ('heart','clap','laugh','fire')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(story_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_story_reactions_story ON story_reactions(story_id,created_at DESC);
CREATE TABLE IF NOT EXISTS story_archives (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
 archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,story_id)
);
CREATE INDEX IF NOT EXISTS idx_story_archives_owner_time
 ON story_archives(user_id,archived_at DESC,story_id DESC);

-- Replies belong to the ephemeral Story and are removed with it on expiry cleanup.
-- Text-only replies avoid leaking public Blogger media into follower-only conversations.
CREATE TABLE IF NOT EXISTS story_replies (
 id TEXT PRIMARY KEY,
 story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 1000),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_story_replies_story_time
 ON story_replies(story_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_story_replies_user_time
 ON story_replies(user_id,created_at DESC);


-- Link verified Blogger media to the exact Blogger post that references it.
-- Removing a reference from one post never deletes the shared media asset.
CREATE TABLE IF NOT EXISTS blogger_media_sources(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 blogger_post_id TEXT NOT NULL,
 media_asset_id TEXT NOT NULL,
 source_updated_at TEXT,
 source_status TEXT NOT NULL DEFAULT 'active' CHECK(source_status IN ('active','removed')),
 first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,blog_id,blogger_post_id,media_asset_id),
 FOREIGN KEY(owner_id,blog_id,media_asset_id) REFERENCES media_assets(owner_id,blog_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_blogger_media_sources_post
 ON blogger_media_sources(owner_id,blog_id,blogger_post_id,source_status);
CREATE INDEX IF NOT EXISTS idx_blogger_media_sources_asset
 ON blogger_media_sources(media_asset_id,source_status);

-- D1 contains only upload lifecycle and ownership metadata, never media bytes.
CREATE TABLE IF NOT EXISTS media_upload_jobs(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 media_identity_id TEXT NOT NULL REFERENCES testagram_media_identities(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 idempotency_key TEXT NOT NULL,
 request_fingerprint TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('uploading','verifying','verified','failed','unknown')),
 provider_post_id TEXT,
 provider_marker TEXT,
 ingestion_method TEXT NOT NULL DEFAULT 'blogger_editor' CHECK(ingestion_method IN ('blogger_editor','mail2blogger')),
 provider_message_id TEXT,
 media_kind TEXT,
 mime_type TEXT,
 filename TEXT,
 bytes INTEGER,
 alt_text TEXT NOT NULL DEFAULT '',
 media_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
 error_code TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_media_upload_jobs_owner_status ON media_upload_jobs(owner_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_upload_jobs_expiry ON media_upload_jobs(updated_at);


-- Lightweight per-IP route throttling; keys are hashed and expire by rolling window.
CREATE TABLE IF NOT EXISTS rate_limits(bucket_key TEXT PRIMARY KEY,window_start INTEGER NOT NULL,hits INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_start);


-- Connect Blogger posts published through Testagram to their account owner for notifications.
CREATE TABLE IF NOT EXISTS blogger_post_owners(post_key TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,blogger_post_id TEXT NOT NULL,title TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_blogger_post_owners_owner ON blogger_post_owners(owner_id,created_at DESC);

-- Feed index for Testagram-created posts across each member's connected Blogger blog.
-- Blogger remains the canonical post/media store; this row is a read-optimized metadata cache.
CREATE TABLE IF NOT EXISTS blogger_public_posts(
 post_key TEXT PRIMARY KEY REFERENCES blogger_post_owners(post_key) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL,
 blogger_post_id TEXT NOT NULL,
 title TEXT NOT NULL DEFAULT '',
 content_html TEXT NOT NULL,
 labels_json TEXT NOT NULL DEFAULT '[]',
 published_at TEXT NOT NULL,
 source_updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 thumbnail_url TEXT,
 has_video INTEGER NOT NULL DEFAULT 0 CHECK(has_video IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_blogger_public_posts_published ON blogger_public_posts(published_at DESC,post_key);
CREATE INDEX IF NOT EXISTS idx_blogger_public_posts_owner ON blogger_public_posts(owner_id,published_at DESC);

-- Durable per-creator/per-blog cursor for bounded public video backfill.
CREATE TABLE IF NOT EXISTS blogger_video_sync_state(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 page_token TEXT,
 completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
 last_synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,blog_id)
);
CREATE INDEX IF NOT EXISTS idx_blogger_video_sync_due ON blogger_video_sync_state(completed,last_synced_at);

-- Optional bounded VPS video-feed ingestion; D1 owns leases, validators and job identity.
CREATE TABLE IF NOT EXISTS blogger_vps_video_ingest_state(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 job_id TEXT,
 etag TEXT,
 last_modified TEXT,
 lease_token TEXT,
 lease_expires_at TEXT,
 last_dispatched_at TEXT,
 last_succeeded_at TEXT,
 retry_after TEXT,
 failure_count INTEGER NOT NULL DEFAULT 0,
 last_error_code TEXT,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,blog_id)
);
CREATE INDEX IF NOT EXISTS idx_blogger_vps_video_ingest_due
 ON blogger_vps_video_ingest_state(retry_after,lease_expires_at,last_dispatched_at,last_succeeded_at);

-- Temporary D1 queue of untrusted VPS video candidates; no content body or binary data is stored.
CREATE TABLE IF NOT EXISTS blogger_vps_video_ingest_candidates(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 job_id TEXT NOT NULL,
 post_id TEXT NOT NULL,
 post_url TEXT NOT NULL,
 content_hash TEXT NOT NULL,
 title TEXT NOT NULL DEFAULT '',
 author TEXT NOT NULL DEFAULT '',
 published_at TEXT,
 source_updated_at TEXT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','rejected')),
 attempts INTEGER NOT NULL DEFAULT 0,
 retry_after TEXT,
 lease_token TEXT,
 lease_expires_at TEXT,
 last_error_code TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT NOT NULL,
 UNIQUE(user_id,blog_id,post_id,content_hash)
);
CREATE INDEX IF NOT EXISTS idx_blogger_vps_video_candidates_due
 ON blogger_vps_video_ingest_candidates(status,retry_after,lease_expires_at,created_at);



-- Structured quote-post relationships. Blogger remains the canonical post; D1 records the edge.
CREATE TABLE IF NOT EXISTS quote_posts(
 quote_post_key TEXT PRIMARY KEY REFERENCES blogger_post_owners(post_key) ON DELETE CASCADE,
 quoted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 original_post_key TEXT NOT NULL CHECK(length(original_post_key) BETWEEN 1 AND 2048),
 original_title TEXT NOT NULL CHECK(length(original_title) BETWEEN 1 AND 300),
 original_author TEXT NOT NULL CHECK(length(original_author) BETWEEN 1 AND 160),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(quote_post_key<>original_post_key)
);
CREATE INDEX IF NOT EXISTS idx_quote_posts_original ON quote_posts(original_post_key,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quote_posts_author ON quote_posts(quoted_by,created_at DESC);

-- Idempotency ledger for Blogger publishing. Unknown means the upstream result is
-- ambiguous; never auto-replay an ambiguous write because Blogger has no idempotency API.
CREATE TABLE IF NOT EXISTS publish_requests(
 idempotency_key TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id) ON DELETE CASCADE,
 payload_hash TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('processing','succeeded','unknown','failed')),
 blogger_post_id TEXT,
 post_url TEXT,
 response_json TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_publish_requests_owner ON publish_requests(owner_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publish_requests_status ON publish_requests(status,updated_at);



-- Public posts published by Page owners and editors.
CREATE TABLE IF NOT EXISTS page_posts(id TEXT PRIMARY KEY,page_id TEXT NOT NULL REFERENCES social_pages(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'visible',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_page_posts_feed ON page_posts(page_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_posts_analytics ON page_posts(page_id,status,created_at DESC);


-- Moderator decisions and audit notes for user-submitted abuse reports.
CREATE TABLE IF NOT EXISTS report_reviews(report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,moderator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL CHECK(status IN ('reviewed','resolved','dismissed')),notes TEXT,reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_report_reviews_moderator ON report_reviews(moderator_id,reviewed_at DESC);


-- Extended Testagram member profile presentation fields; Blogger/Google remain identity authorities.
CREATE TABLE IF NOT EXISTS member_profile_details(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,website TEXT NOT NULL DEFAULT '',location TEXT NOT NULL DEFAULT '',cover_url TEXT NOT NULL DEFAULT '',headline TEXT NOT NULL DEFAULT '',pronouns TEXT NOT NULL DEFAULT '',profile_category TEXT NOT NULL DEFAULT '',profile_fields_json TEXT NOT NULL DEFAULT '{}',social_links_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS member_profile_branding(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,avatar_url TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);


-- Testagram privacy, follow requests and trust controls.
CREATE TABLE IF NOT EXISTS member_profile_controls(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 is_private INTEGER NOT NULL DEFAULT 0 CHECK(is_private IN (0,1)),
 pinned_post_key TEXT NOT NULL DEFAULT '',
 verified_at TEXT,
 verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS follow_requests(
 requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(requester_id,target_id),
 CHECK(requester_id<>target_id)
);
CREATE INDEX IF NOT EXISTS idx_follow_requests_target ON follow_requests(target_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_follow_requests_requester ON follow_requests(requester_id,status,created_at DESC);


-- Testagram Marketplace: product catalog, persistent carts and auditable order records.
CREATE TABLE IF NOT EXISTS market_products(
 id TEXT PRIMARY KEY,
 seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 category TEXT NOT NULL DEFAULT 'General',
 price_kes INTEGER NOT NULL CHECK(price_kes>0),
 stock INTEGER NOT NULL DEFAULT 1 CHECK(stock>=0),
 image_url TEXT,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','sold_out','removed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_products_public ON market_products(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_products_seller ON market_products(seller_id,created_at DESC);
CREATE TABLE IF NOT EXISTS market_cart_items(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity>0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,product_id)
);
CREATE INDEX IF NOT EXISTS idx_market_cart_user ON market_cart_items(user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS market_orders(
 id TEXT PRIMARY KEY,
 buyer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 buyer_name TEXT NOT NULL,
 phone TEXT NOT NULL,
 delivery_address TEXT NOT NULL,
 payment_method TEXT NOT NULL CHECK(payment_method IN ('cash_on_delivery','pay_on_delivery')),
 status TEXT NOT NULL DEFAULT 'pending_seller_confirmation' CHECK(status IN ('pending_seller_confirmation','accepted','ready','dispatched','delivered','cancelled')),
 subtotal_kes INTEGER NOT NULL CHECK(subtotal_kes>0),
 delivery_note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_orders_buyer ON market_orders(buyer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_orders_seller ON market_orders(seller_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS market_order_items(
 id TEXT PRIMARY KEY,
 order_id TEXT NOT NULL REFERENCES market_orders(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES market_products(id),
 product_title TEXT NOT NULL,
 unit_price_kes INTEGER NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity>0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_order_items_order ON market_order_items(order_id);

CREATE TABLE IF NOT EXISTS notification_preferences(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,likes INTEGER NOT NULL DEFAULT 1,comments INTEGER NOT NULL DEFAULT 1,follows INTEGER NOT NULL DEFAULT 1,reposts INTEGER NOT NULL DEFAULT 1,messages INTEGER NOT NULL DEFAULT 1,commerce INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS seller_verifications(id TEXT PRIMARY KEY,user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,legal_name TEXT NOT NULL,phone TEXT NOT NULL,business_name TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),reviewer_id TEXT REFERENCES users(id),review_note TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_seller_verification_status ON seller_verifications(status,created_at);
CREATE TABLE IF NOT EXISTS market_payments(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES market_orders(id),buyer_id TEXT NOT NULL REFERENCES users(id),amount_kes INTEGER NOT NULL,phone TEXT NOT NULL,provider TEXT NOT NULL DEFAULT 'mpesa',merchant_request_id TEXT,checkout_request_id TEXT UNIQUE,receipt_number TEXT UNIQUE,status TEXT NOT NULL DEFAULT 'initiated' CHECK(status IN ('initiated','pending','paid','failed','cancelled')),result_code TEXT,result_description TEXT,raw_callback TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_market_payments_order ON market_payments(order_id,created_at);
CREATE TABLE IF NOT EXISTS market_delivery_events(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES market_orders(id) ON DELETE CASCADE,actor_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL,carrier TEXT NOT NULL DEFAULT '',tracking_number TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_delivery_order ON market_delivery_events(order_id,created_at);
CREATE TABLE IF NOT EXISTS market_refunds(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES market_orders(id),requester_id TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL,amount_kes INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','rejected','processed')),reviewer_id TEXT REFERENCES users(id),review_note TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_refunds_order ON market_refunds(order_id,created_at);

-- Browser/Android-compatible Web Push endpoint registry. Private subscription keys are stored per account and never returned to clients.
CREATE TABLE IF NOT EXISTS push_subscriptions(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 endpoint TEXT NOT NULL UNIQUE,
 p256dh TEXT NOT NULL,
 auth TEXT NOT NULL,
 user_agent TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id,created_at DESC);


-- Curated people lists and shareable onboarding starter packs.
CREATE TABLE IF NOT EXISTS social_lists(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('public','private')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_social_lists_discovery ON social_lists(visibility,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_lists_owner ON social_lists(owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS social_list_members(
 list_id TEXT NOT NULL REFERENCES social_lists(id) ON DELETE CASCADE,
 member_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 added_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(list_id,member_id)
);
CREATE INDEX IF NOT EXISTS idx_social_list_members_member ON social_list_members(member_id,list_id);
CREATE TABLE IF NOT EXISTS starter_packs(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','private')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_starter_packs_discovery ON starter_packs(visibility,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_starter_packs_owner ON starter_packs(owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS starter_pack_members(
 pack_id TEXT NOT NULL REFERENCES starter_packs(id) ON DELETE CASCADE,
 member_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 position INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(pack_id,member_id)
);
CREATE INDEX IF NOT EXISTS idx_starter_pack_members_member ON starter_pack_members(member_id,pack_id);
CREATE TABLE IF NOT EXISTS starter_pack_feeds(
 pack_id TEXT NOT NULL REFERENCES starter_packs(id) ON DELETE CASCADE,
 feed_id TEXT NOT NULL REFERENCES custom_feeds(id) ON DELETE CASCADE,
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 2),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(pack_id,feed_id)
);
CREATE INDEX IF NOT EXISTS idx_starter_pack_feeds_feed ON starter_pack_feeds(feed_id,pack_id);


-- One-vote-per-member polls attached to canonical Blogger post URLs.
CREATE TABLE IF NOT EXISTS polls(
 id TEXT PRIMARY KEY,
 post_key TEXT NOT NULL UNIQUE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 question TEXT NOT NULL,
 ends_at INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_polls_ends ON polls(ends_at);
CREATE TABLE IF NOT EXISTS poll_options(
 id TEXT PRIMARY KEY,
 poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
 option_text TEXT NOT NULL,
 position INTEGER NOT NULL DEFAULT 0,
 UNIQUE(poll_id,position)
);
CREATE INDEX IF NOT EXISTS idx_poll_options_poll ON poll_options(poll_id,position);
CREATE TABLE IF NOT EXISTS poll_votes(
 id TEXT PRIMARY KEY,
 poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
 option_id TEXT NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(poll_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_poll_votes_option ON poll_votes(option_id);
CREATE INDEX IF NOT EXISTS idx_poll_votes_poll_user ON poll_votes(poll_id,user_id);
CREATE INDEX IF NOT EXISTS idx_poll_votes_user_poll ON poll_votes(user_id,poll_id,option_id);


-- Member mutes and per-account keyword filters are private to each member.
CREATE TABLE IF NOT EXISTS muted_users(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 muted_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,muted_user_id),
 CHECK(user_id<>muted_user_id)
);
CREATE INDEX IF NOT EXISTS idx_muted_users_target ON muted_users(muted_user_id,user_id);
CREATE TABLE IF NOT EXISTS muted_keywords(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 keyword TEXT NOT NULL CHECK(length(keyword)>=2 AND length(keyword)<=80),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,keyword)
);
CREATE INDEX IF NOT EXISTS idx_muted_keywords_user ON muted_keywords(user_id,created_at DESC);


-- Threaded discussion on knowledge answers (separate from Blogger post comments).
CREATE TABLE IF NOT EXISTS answer_comments(
 id TEXT PRIMARY KEY,
 answer_id TEXT NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_answer_comments_answer ON answer_comments(answer_id,status,created_at);

-- Durable Web Push outbox. Payloads are intentionally generic: private message/post
-- content is never sent to a third-party push service.
CREATE TABLE IF NOT EXISTS push_jobs(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,
 entity_key TEXT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','partial','no_subscribers')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_push_jobs_pending ON push_jobs(status,created_at);
CREATE TABLE IF NOT EXISTS push_deliveries(
 id TEXT PRIMARY KEY,
 job_id TEXT NOT NULL REFERENCES push_jobs(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','retry','delivered','expired','dead')),
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at INTEGER NOT NULL DEFAULT 0,
 last_status INTEGER,
 last_error TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(job_id,subscription_id)
);
CREATE INDEX IF NOT EXISTS idx_push_deliveries_due ON push_deliveries(status,next_attempt_at,created_at);


-- ActivityPub federation state. Original media binaries remain in Blogger;
-- D1 stores identity, relationship, activity, delivery and attachment metadata only.
CREATE TABLE IF NOT EXISTS federation_accounts(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 actor_url TEXT NOT NULL UNIQUE,
 public_key_pem TEXT NOT NULL,
 private_key_encrypted TEXT NOT NULL,
 key_id TEXT NOT NULL UNIQUE,
 accept_follow_requests INTEGER NOT NULL DEFAULT 1 CHECK(accept_follow_requests IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_accounts_enabled ON federation_accounts(enabled,actor_url);

-- Retired actor public keys remain discoverable during a bounded signature rollover.
CREATE TABLE IF NOT EXISTS federation_actor_key_history(
 key_id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 public_key_pem TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_federation_actor_key_history_user ON federation_actor_key_history(user_id,expires_at);

CREATE TABLE IF NOT EXISTS federation_remote_actors(
 actor_url TEXT PRIMARY KEY,
 preferred_username TEXT NOT NULL DEFAULT '',
 domain TEXT NOT NULL,
 inbox_url TEXT NOT NULL,
 shared_inbox_url TEXT,
 public_key_id TEXT NOT NULL,
 public_key_pem TEXT NOT NULL,
 display_name TEXT NOT NULL DEFAULT '',
 summary TEXT NOT NULL DEFAULT '',
 avatar_url TEXT,
 fetched_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1))
);
CREATE INDEX IF NOT EXISTS idx_federation_remote_actors_domain ON federation_remote_actors(domain);

CREATE TABLE IF NOT EXISTS federation_follows(
 local_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 remote_actor_url TEXT NOT NULL REFERENCES federation_remote_actors(actor_url) ON DELETE CASCADE,
 direction TEXT NOT NULL CHECK(direction IN ('inbound','outbound')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','undone')),
 inbox_url TEXT NOT NULL,
 follow_activity_json TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(local_user_id,remote_actor_url,direction)
);
CREATE INDEX IF NOT EXISTS idx_federation_follows_remote ON federation_follows(remote_actor_url,direction,status);
CREATE INDEX IF NOT EXISTS idx_federation_follows_local ON federation_follows(local_user_id,direction,status,created_at DESC);

CREATE TABLE IF NOT EXISTS federation_activities(
 activity_id TEXT PRIMARY KEY,
 actor_url TEXT NOT NULL,
 activity_type TEXT NOT NULL,
 object_id TEXT,
 received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_federation_activities_actor ON federation_activities(actor_url,received_at DESC);

CREATE TABLE IF NOT EXISTS federation_objects(
 object_id TEXT PRIMARY KEY,
 actor_url TEXT NOT NULL REFERENCES federation_remote_actors(actor_url) ON DELETE CASCADE,
 attributed_to TEXT NOT NULL,
 content_html TEXT NOT NULL DEFAULT '',
 content_text TEXT NOT NULL DEFAULT '',
 canonical_url TEXT,
 published_at TEXT NOT NULL,
 in_reply_to TEXT,
 visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','followers')),
 deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)),
 attachments_json TEXT NOT NULL DEFAULT '[]',
 received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_objects_feed ON federation_objects(actor_url,deleted,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_federation_objects_replies ON federation_objects(in_reply_to,deleted,visibility,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_federation_objects_discovery ON federation_objects(visibility,deleted,published_at DESC,actor_url);
CREATE INDEX IF NOT EXISTS idx_federation_objects_reply ON federation_objects(in_reply_to,published_at);

CREATE TABLE IF NOT EXISTS federation_delivery_jobs(
 id TEXT PRIMARY KEY,
 local_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 activity_id TEXT NOT NULL,
 inbox_url TEXT NOT NULL,
 payload_json TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','retry','delivered','dead')),
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at INTEGER NOT NULL DEFAULT 0,
 last_status INTEGER,
 last_error TEXT,
 relay_job_id TEXT,
 relay_lease_token TEXT,
 relay_lease_expires_at INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(activity_id,inbox_url)
);
CREATE INDEX IF NOT EXISTS idx_federation_delivery_due ON federation_delivery_jobs(status,next_attempt_at,created_at);
CREATE INDEX IF NOT EXISTS idx_federation_delivery_relay_lease ON federation_delivery_jobs(relay_lease_expires_at,status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_federation_delivery_relay_job_id ON federation_delivery_jobs(relay_job_id) WHERE relay_job_id IS NOT NULL;

-- Durable replay protection for signed optional Instabox federation-relay requests.
CREATE TABLE IF NOT EXISTS federation_relay_request_nonces (
 nonce_hash TEXT PRIMARY KEY,
 expires_at INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_relay_request_nonces_expiry ON federation_relay_request_nonces(expires_at);

-- Legacy fixed-window limiter retained for in-place upgrades; runtime uses the rolling timestamp ledger below.
CREATE TABLE IF NOT EXISTS federation_domain_limits(
 domain TEXT PRIMARY KEY,
 window_started_at INTEGER NOT NULL,
 delivery_count INTEGER NOT NULL DEFAULT 0 CHECK(delivery_count BETWEEN 0 AND 5),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_domain_limits_updated ON federation_domain_limits(updated_at);

-- Individual attempt timestamps make the 60-second host budget truly sliding.
-- A single INSERT ... SELECT reservation is atomic across concurrent D1 cron invocations.
CREATE TABLE IF NOT EXISTS federation_domain_delivery_attempts(
 domain TEXT NOT NULL,
 attempted_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_federation_domain_delivery_attempts_domain_time
 ON federation_domain_delivery_attempts(domain,attempted_at);
CREATE INDEX IF NOT EXISTS idx_federation_domain_delivery_attempts_time
 ON federation_domain_delivery_attempts(attempted_at);

CREATE TABLE IF NOT EXISTS federation_remote_likes(
 object_id TEXT NOT NULL,
 actor_url TEXT NOT NULL REFERENCES federation_remote_actors(actor_url) ON DELETE CASCADE,
 activity_id TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(object_id,actor_url)
);
CREATE INDEX IF NOT EXISTS idx_federation_remote_likes_object ON federation_remote_likes(object_id,created_at DESC);

CREATE TABLE IF NOT EXISTS federation_remote_blocks(
 local_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 actor_url TEXT NOT NULL REFERENCES federation_remote_actors(actor_url) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(local_user_id,actor_url)
);

-- Locally authored public Blogger posts explicitly shared to the Fediverse.
CREATE TABLE IF NOT EXISTS federation_local_objects(
 object_id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 post_key TEXT NOT NULL,
 content_html TEXT NOT NULL DEFAULT '',
 canonical_url TEXT NOT NULL,
 published_at TEXT NOT NULL,
 activity_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(user_id,post_key)
);
CREATE INDEX IF NOT EXISTS idx_federation_local_objects_user ON federation_local_objects(user_id,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_federation_local_objects_post ON federation_local_objects(post_key,object_id,canonical_url);

-- Remote boosts of locally authored Blogger posts are separate from boosts of
-- remote federation_objects because the target row belongs to federation_local_objects.
CREATE TABLE IF NOT EXISTS federation_remote_local_announces(
 activity_id TEXT PRIMARY KEY,
 actor_url TEXT NOT NULL REFERENCES federation_remote_actors(actor_url) ON DELETE CASCADE,
 object_id TEXT NOT NULL REFERENCES federation_local_objects(object_id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(actor_url,object_id)
);
CREATE INDEX IF NOT EXISTS idx_federation_remote_local_announces_object ON federation_remote_local_announces(object_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_federation_remote_local_announces_actor ON federation_remote_local_announces(actor_url,created_at DESC);


-- Federated replies and interactions are metadata only; Blogger remains the canonical post/media store.
CREATE TABLE IF NOT EXISTS federation_local_replies(
 id TEXT PRIMARY KEY,
 object_id TEXT NOT NULL UNIQUE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 post_key TEXT NOT NULL,
 activity_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_local_replies_post ON federation_local_replies(post_key,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_federation_local_replies_object ON federation_local_replies(post_key,object_id);
CREATE TABLE IF NOT EXISTS federation_local_interactions(
 local_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 object_id TEXT NOT NULL,
 interaction_type TEXT NOT NULL CHECK(interaction_type IN ('Like','Announce')),
 activity_id TEXT NOT NULL UNIQUE,
 activity_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(local_user_id,object_id,interaction_type)
);
CREATE INDEX IF NOT EXISTS idx_federation_local_interactions_user ON federation_local_interactions(local_user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS federation_remote_announces(
 activity_id TEXT PRIMARY KEY,
 actor_url TEXT NOT NULL REFERENCES federation_remote_actors(actor_url) ON DELETE CASCADE,
 object_id TEXT NOT NULL REFERENCES federation_objects(object_id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_remote_announces_actor ON federation_remote_announces(actor_url,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_federation_remote_announces_object ON federation_remote_announces(object_id,created_at DESC);

CREATE TABLE IF NOT EXISTS federation_moderation(
 object_id TEXT PRIMARY KEY REFERENCES federation_objects(object_id) ON DELETE CASCADE,
 moderator_id TEXT NOT NULL REFERENCES users(id),
 report_id TEXT REFERENCES reports(id) ON DELETE SET NULL,
 action TEXT NOT NULL CHECK(action IN ('hidden')),
 reason TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_federation_moderation_action ON federation_moderation(action,updated_at DESC);


-- Member-controlled external profile links (maximum five enforced by the Worker).
CREATE TABLE IF NOT EXISTS member_profile_links(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 48),
 url TEXT NOT NULL CHECK(length(url) BETWEEN 9 AND 2048),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 4),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(user_id,url),
 UNIQUE(user_id,position)
);
CREATE INDEX IF NOT EXISTS idx_member_profile_links_user ON member_profile_links(user_id,position);


-- Local replies form one-level threaded conversations beneath a root social comment.
CREATE TABLE IF NOT EXISTS social_comment_replies(
 id TEXT PRIMARY KEY,
 parent_comment_id TEXT NOT NULL REFERENCES social_comments(id) ON DELETE CASCADE,
 parent_reply_id TEXT REFERENCES social_comment_replies(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden','deleted')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(parent_reply_id IS NULL OR parent_reply_id<>id)
);
CREATE INDEX IF NOT EXISTS idx_social_comment_replies_parent ON social_comment_replies(parent_comment_id,status,created_at ASC);
CREATE INDEX IF NOT EXISTS idx_social_comment_replies_parent_recursive ON social_comment_replies(parent_comment_id,parent_reply_id,status,created_at ASC,id ASC);
CREATE INDEX IF NOT EXISTS idx_social_comment_replies_parent_reply ON social_comment_replies(parent_reply_id,status,created_at ASC,id ASC);
CREATE TABLE IF NOT EXISTS social_comment_reply_media(
 reply_id TEXT NOT NULL REFERENCES social_comment_replies(id) ON DELETE CASCADE,
 media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
 position INTEGER NOT NULL DEFAULT 0 CHECK(position BETWEEN 0 AND 3),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(reply_id,media_asset_id),
 UNIQUE(reply_id,position)
);
CREATE INDEX IF NOT EXISTS idx_social_comment_reply_media_asset ON social_comment_reply_media(media_asset_id);
CREATE TABLE IF NOT EXISTS social_comment_reply_reactions(
 reply_id TEXT NOT NULL REFERENCES social_comment_replies(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction TEXT NOT NULL CHECK(reaction IN ('heart','laugh','wow','sad','angry','fire','clap','pray')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(reply_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_social_comment_reply_reactions_reply ON social_comment_reply_reactions(reply_id,reaction);
CREATE TRIGGER IF NOT EXISTS social_comment_replies_parent_root_insert
BEFORE INSERT ON social_comment_replies
WHEN NEW.parent_reply_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM social_comment_replies parent
 WHERE parent.id=NEW.parent_reply_id AND parent.parent_comment_id=NEW.parent_comment_id
)
BEGIN SELECT RAISE(ABORT,'reply parent must belong to the same root comment'); END;
CREATE TRIGGER IF NOT EXISTS social_comment_replies_parent_root_update
BEFORE UPDATE OF parent_reply_id,parent_comment_id ON social_comment_replies
WHEN NEW.parent_reply_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM social_comment_replies parent
 WHERE parent.id=NEW.parent_reply_id AND parent.parent_comment_id=NEW.parent_comment_id
)
BEGIN SELECT RAISE(ABORT,'reply parent must belong to the same root comment'); END;


-- Community operations: private join approvals, moderation state, bans and audit history.
-- Kept separate from the legacy core tables so this migration is safe to re-run.
CREATE TABLE IF NOT EXISTS community_join_requests(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
 reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(community_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_join_requests_queue ON community_join_requests(community_id,status,created_at ASC);
CREATE INDEX IF NOT EXISTS idx_community_join_requests_user ON community_join_requests(user_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS community_bans(
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL DEFAULT '',
 expires_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(community_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_bans_expiry ON community_bans(expires_at);

CREATE TABLE IF NOT EXISTS community_post_states(
 post_id TEXT PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','removed','locked')),
 pinned_at TEXT,
 moderated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 moderation_reason TEXT,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_post_states_status ON community_post_states(status,pinned_at);

CREATE TABLE IF NOT EXISTS community_audit_log(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 action TEXT NOT NULL,
 target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 target_post_id TEXT REFERENCES community_posts(id) ON DELETE SET NULL,
 details_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_audit_log_feed ON community_audit_log(community_id,created_at DESC);

CREATE TABLE IF NOT EXISTS community_question_links(
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(community_id,question_id)
);
CREATE INDEX IF NOT EXISTS idx_community_question_links_feed ON community_question_links(community_id,created_at DESC);
CREATE TABLE IF NOT EXISTS community_role_permissions(
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 role TEXT NOT NULL CHECK(role IN ('admin','moderator')),
 permission TEXT NOT NULL CHECK(permission IN ('manage_members','manage_settings','moderate_content','review_submissions','review_appeals','pin_posts','feature_answers','view_analytics')),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(community_id,role,permission)
);
CREATE INDEX IF NOT EXISTS idx_community_role_permissions_role ON community_role_permissions(community_id,role,permission);

CREATE TABLE IF NOT EXISTS community_settings(
 community_id TEXT PRIMARY KEY REFERENCES communities(id) ON DELETE CASCADE,
 guidelines TEXT NOT NULL DEFAULT '',
 welcome_message TEXT NOT NULL DEFAULT '',
 allow_questions INTEGER NOT NULL DEFAULT 1 CHECK(allow_questions IN (0,1)),
 allow_member_posts INTEGER NOT NULL DEFAULT 1 CHECK(allow_member_posts IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- Community knowledge discussions: bounded-depth replies, lightweight reactions and opt-in subscriptions.
CREATE TABLE IF NOT EXISTS community_discussion_replies(
 id TEXT PRIMARY KEY,
 post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
 parent_reply_id TEXT REFERENCES community_discussion_replies(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 3000),
 depth INTEGER NOT NULL DEFAULT 0 CHECK(depth BETWEEN 0 AND 3),
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden','deleted')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_discussion_replies_post ON community_discussion_replies(post_id,status,created_at ASC,id ASC);
CREATE INDEX IF NOT EXISTS idx_community_discussion_replies_parent ON community_discussion_replies(parent_reply_id,status,created_at ASC);
CREATE TABLE IF NOT EXISTS community_discussion_subscriptions(
 post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(post_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_discussion_subscriptions_user ON community_discussion_subscriptions(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS community_discussion_reactions(
 id TEXT PRIMARY KEY,
 post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
 reply_id TEXT REFERENCES community_discussion_replies(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction TEXT NOT NULL CHECK(reaction IN ('like','helpful','insightful')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(reply_id IS NULL OR reply_id<>'')
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_discussion_reactions_post_user ON community_discussion_reactions(post_id,user_id) WHERE reply_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_discussion_reactions_reply_user ON community_discussion_reactions(reply_id,user_id) WHERE reply_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_community_discussion_reactions_post ON community_discussion_reactions(post_id,reaction);


-- Immutable answer history and contributor expertise / governance.
CREATE TABLE IF NOT EXISTS answer_revisions(
 id TEXT PRIMARY KEY,
 answer_id TEXT NOT NULL REFERENCES answers(id) ON DELETE RESTRICT,
 revision_number INTEGER NOT NULL CHECK(revision_number>0),
 body TEXT NOT NULL,
 editor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(answer_id,revision_number)
);
CREATE INDEX IF NOT EXISTS idx_answer_revisions_answer ON answer_revisions(answer_id,revision_number DESC);
CREATE TRIGGER IF NOT EXISTS answer_revisions_no_update BEFORE UPDATE ON answer_revisions BEGIN SELECT RAISE(ABORT,'answer revisions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS answer_revisions_no_delete BEFORE DELETE ON answer_revisions BEGIN SELECT RAISE(ABORT,'answer revisions are immutable'); END;

CREATE TABLE IF NOT EXISTS community_member_expertise(
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expertise TEXT NOT NULL DEFAULT '',
 credentials TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(community_id,user_id),
 CHECK(length(expertise)<=500),
 CHECK(length(credentials)<=1000)
);
CREATE INDEX IF NOT EXISTS idx_community_expertise_user ON community_member_expertise(user_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS community_appeals(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 ban_created_at TEXT,
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 10 AND 2000),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','upheld','overturned','withdrawn')),
 reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 review_note TEXT NOT NULL DEFAULT '',
 reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_appeals_one_pending ON community_appeals(community_id,user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS idx_community_appeals_queue ON community_appeals(community_id,status,created_at ASC);

CREATE TABLE IF NOT EXISTS featured_answers(
 question_id TEXT PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
 answer_id TEXT NOT NULL UNIQUE REFERENCES answers(id) ON DELETE CASCADE,
 selected_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_featured_answers_selected ON featured_answers(selected_by,created_at DESC);


-- Member submissions give community teams a review queue before publication.
CREATE TABLE IF NOT EXISTS community_submissions(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 content_type TEXT NOT NULL CHECK(content_type IN ('post','question')),
 title TEXT NOT NULL DEFAULT '',
 body TEXT NOT NULL DEFAULT '',
 topics TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
 reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 reviewed_at TEXT,
 review_note TEXT NOT NULL DEFAULT '',
 published_post_id TEXT,
 published_question_id TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_submissions_queue ON community_submissions(community_id,status,created_at ASC);
CREATE INDEX IF NOT EXISTS idx_community_submissions_author ON community_submissions(user_id,status,created_at DESC);


-- Immutable answer history and contributor expertise / governance.
CREATE TABLE IF NOT EXISTS answer_revisions(
 id TEXT PRIMARY KEY,
 answer_id TEXT NOT NULL REFERENCES answers(id) ON DELETE RESTRICT,
 revision_number INTEGER NOT NULL CHECK(revision_number>0),
 body TEXT NOT NULL,
 editor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(answer_id,revision_number)
);
CREATE INDEX IF NOT EXISTS idx_answer_revisions_answer ON answer_revisions(answer_id,revision_number DESC);
CREATE TRIGGER IF NOT EXISTS answer_revisions_no_update BEFORE UPDATE ON answer_revisions BEGIN SELECT RAISE(ABORT,'answer revisions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS answer_revisions_no_delete BEFORE DELETE ON answer_revisions BEGIN SELECT RAISE(ABORT,'answer revisions are immutable'); END;

CREATE TABLE IF NOT EXISTS community_member_expertise(
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expertise TEXT NOT NULL DEFAULT '',
 credentials TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(community_id,user_id),
 CHECK(length(expertise)<=500),
 CHECK(length(credentials)<=1000)
);
CREATE INDEX IF NOT EXISTS idx_community_expertise_user ON community_member_expertise(user_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS community_appeals(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 ban_created_at TEXT,
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 10 AND 2000),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','upheld','overturned','withdrawn')),
 reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 review_note TEXT NOT NULL DEFAULT '',
 reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_appeals_one_pending ON community_appeals(community_id,user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS idx_community_appeals_queue ON community_appeals(community_id,status,created_at ASC);

CREATE TABLE IF NOT EXISTS featured_answers(
 question_id TEXT PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
 answer_id TEXT NOT NULL UNIQUE REFERENCES answers(id) ON DELETE CASCADE,
 selected_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_featured_answers_selected ON featured_answers(selected_by,created_at DESC);

-- Creator economy: offers and auditable M-Pesa-backed supporter transactions.
-- A paid transaction is recorded only after the Safaricom callback is reconciled.
-- Creator balances are payable liabilities, not withdrawable cash until a payout rail is verified.
CREATE TABLE IF NOT EXISTS creator_offers(
 id TEXT PRIMARY KEY,
 creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 price_kes INTEGER NOT NULL CHECK(price_kes BETWEEN 10 AND 1000000),
 billing_interval TEXT NOT NULL CHECK(billing_interval IN ('monthly','yearly','one_time')),
 perks_json TEXT NOT NULL DEFAULT '[]',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','archived')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_offers_public ON creator_offers(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_offers_owner ON creator_offers(creator_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS creator_transactions(
 id TEXT PRIMARY KEY,
 creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 supporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 offer_id TEXT REFERENCES creator_offers(id) ON DELETE SET NULL,
 amount_kes INTEGER NOT NULL CHECK(amount_kes BETWEEN 10 AND 1000000),
 platform_fee_kes INTEGER NOT NULL CHECK(platform_fee_kes>=0),
 creator_net_kes INTEGER NOT NULL CHECK(creator_net_kes>=0),
 phone TEXT NOT NULL,
 provider TEXT NOT NULL DEFAULT 'mpesa',
 merchant_request_id TEXT,
 checkout_request_id TEXT UNIQUE,
 receipt_number TEXT UNIQUE,
 status TEXT NOT NULL DEFAULT 'initiated' CHECK(status IN ('initiated','pending','paid','failed','reconciliation_hold','refunded')),
 period_start TEXT,
 period_end TEXT,
 result_code TEXT,
 result_description TEXT,
 raw_callback TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(creator_id<>supporter_id),
 CHECK(platform_fee_kes+creator_net_kes=amount_kes)
);
CREATE INDEX IF NOT EXISTS idx_creator_transactions_creator ON creator_transactions(creator_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_transactions_supporter ON creator_transactions(supporter_id,created_at DESC);

-- ISO-currency price snapshots. KES is stored as integer minor units (100 = KES 1).
CREATE TABLE IF NOT EXISTS creator_offer_prices(
 offer_id TEXT PRIMARY KEY REFERENCES creator_offers(id) ON DELETE CASCADE,
 currency TEXT NOT NULL DEFAULT 'KES' CHECK(currency='KES'),
 price_minor INTEGER NOT NULL CHECK(price_minor BETWEEN 2000 AND 100000000 AND price_minor%100=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Immutable pricing/fee breakdown captured when a payment intent is created.
CREATE TABLE IF NOT EXISTS creator_transaction_components(
 transaction_id TEXT PRIMARY KEY REFERENCES creator_transactions(id) ON DELETE RESTRICT,
 currency TEXT NOT NULL DEFAULT 'KES' CHECK(currency='KES'),
 gross_minor INTEGER NOT NULL CHECK(gross_minor>0),
 provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0),
 platform_fee_minor INTEGER NOT NULL CHECK(platform_fee_minor>=0),
 tax_withheld_minor INTEGER NOT NULL DEFAULT 0 CHECK(tax_withheld_minor>=0),
 reserve_minor INTEGER NOT NULL DEFAULT 0 CHECK(reserve_minor>=0),
 creator_net_minor INTEGER NOT NULL CHECK(creator_net_minor>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(gross_minor=provider_fee_minor+platform_fee_minor+tax_withheld_minor+reserve_minor+creator_net_minor)
);
CREATE TRIGGER IF NOT EXISTS creator_transaction_components_no_update BEFORE UPDATE ON creator_transaction_components BEGIN SELECT RAISE(ABORT,'creator transaction components are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_transaction_components_no_delete BEFORE DELETE ON creator_transaction_components BEGIN SELECT RAISE(ABORT,'creator transaction components are immutable'); END;

CREATE TABLE IF NOT EXISTS creator_ledger_accounts(
 id TEXT PRIMARY KEY,
 owner_type TEXT NOT NULL CHECK(owner_type IN ('platform','creator')),
 owner_id TEXT NOT NULL,
 account_code TEXT NOT NULL CHECK(account_code IN ('mpesa_clearing','creator_payable','platform_fee_revenue','provider_fee_payable','tax_withheld_payable','creator_reserve_payable')),
 currency TEXT NOT NULL CHECK(currency='KES'),
 normal_balance TEXT NOT NULL CHECK(normal_balance IN ('debit','credit')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(owner_type,owner_id,account_code,currency)
);
CREATE INDEX IF NOT EXISTS idx_creator_ledger_accounts_owner ON creator_ledger_accounts(owner_type,owner_id,account_code);

CREATE TABLE IF NOT EXISTS creator_journals(
 id TEXT PRIMARY KEY,
 transaction_id TEXT NOT NULL UNIQUE REFERENCES creator_transactions(id) ON DELETE RESTRICT,
 entry_type TEXT NOT NULL CHECK(entry_type IN ('payment_confirmed','refund','dispute_adjustment','payout','payout_return')),
 currency TEXT NOT NULL CHECK(currency='KES'),
 description TEXT NOT NULL DEFAULT '',
 idempotency_key TEXT NOT NULL UNIQUE,
 reverses_journal_id TEXT REFERENCES creator_journals(id) ON DELETE RESTRICT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_journals_created ON creator_journals(created_at DESC);

CREATE TABLE IF NOT EXISTS creator_journal_lines(
 id TEXT PRIMARY KEY,
 journal_id TEXT NOT NULL REFERENCES creator_journals(id) ON DELETE RESTRICT,
 account_id TEXT NOT NULL REFERENCES creator_ledger_accounts(id) ON DELETE RESTRICT,
 currency TEXT NOT NULL CHECK(currency='KES'),
 debit_minor INTEGER NOT NULL DEFAULT 0 CHECK(debit_minor>=0),
 credit_minor INTEGER NOT NULL DEFAULT 0 CHECK(credit_minor>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(journal_id,account_id),
 CHECK((debit_minor>0 AND credit_minor=0) OR (credit_minor>0 AND debit_minor=0))
);
CREATE INDEX IF NOT EXISTS idx_creator_journal_lines_account ON creator_journal_lines(account_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_journals_no_update BEFORE UPDATE ON creator_journals BEGIN SELECT RAISE(ABORT,'creator journals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_journals_no_delete BEFORE DELETE ON creator_journals BEGIN SELECT RAISE(ABORT,'creator journals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_journal_lines_no_update BEFORE UPDATE ON creator_journal_lines BEGIN SELECT RAISE(ABORT,'creator journal lines are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_journal_lines_no_delete BEFORE DELETE ON creator_journal_lines BEGIN SELECT RAISE(ABORT,'creator journal lines are immutable'); END;
CREATE VIEW IF NOT EXISTS creator_journal_balances AS
 SELECT j.id AS journal_id,j.transaction_id,j.currency,
        COALESCE(SUM(l.debit_minor),0) AS debit_total_minor,
        COALESCE(SUM(l.credit_minor),0) AS credit_total_minor,
        COUNT(l.id) AS line_count
 FROM creator_journals j LEFT JOIN creator_journal_lines l ON l.journal_id=j.id
 GROUP BY j.id,j.transaction_id,j.currency;

CREATE TABLE IF NOT EXISTS creator_checkout_idempotency(
 supporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 128),
 offer_id TEXT NOT NULL REFERENCES creator_offers(id) ON DELETE RESTRICT,
 transaction_id TEXT NOT NULL UNIQUE REFERENCES creator_transactions(id) ON DELETE RESTRICT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(supporter_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_creator_checkout_idempotency_transaction ON creator_checkout_idempotency(transaction_id);

CREATE TRIGGER IF NOT EXISTS creator_ledger_accounts_no_update BEFORE UPDATE ON creator_ledger_accounts BEGIN SELECT RAISE(ABORT,'creator ledger accounts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_ledger_accounts_no_delete BEFORE DELETE ON creator_ledger_accounts BEGIN SELECT RAISE(ABORT,'creator ledger accounts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_checkout_idempotency_no_update BEFORE UPDATE ON creator_checkout_idempotency BEGIN SELECT RAISE(ABORT,'creator checkout idempotency records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_checkout_idempotency_no_delete BEFORE DELETE ON creator_checkout_idempotency BEGIN SELECT RAISE(ABORT,'creator checkout idempotency records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_journal_line_currency_guard BEFORE INSERT ON creator_journal_lines
 WHEN NOT EXISTS(SELECT 1 FROM creator_ledger_accounts a JOIN creator_journals j ON j.id=NEW.journal_id WHERE a.id=NEW.account_id AND a.currency=NEW.currency AND j.currency=NEW.currency)
 BEGIN SELECT RAISE(ABORT,'creator journal line currency mismatch'); END;

CREATE TABLE IF NOT EXISTS creator_memberships(
 id TEXT PRIMARY KEY,
 transaction_id TEXT NOT NULL UNIQUE REFERENCES creator_transactions(id) ON DELETE RESTRICT,
 creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 member_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 offer_id TEXT REFERENCES creator_offers(id) ON DELETE SET NULL,
 starts_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ends_at TEXT,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(creator_id<>member_id)
);
CREATE INDEX IF NOT EXISTS idx_creator_memberships_member ON creator_memberships(member_id,status,ends_at);
CREATE INDEX IF NOT EXISTS idx_creator_memberships_creator ON creator_memberships(creator_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_memberships_offer ON creator_memberships(offer_id,member_id,status);

CREATE TABLE IF NOT EXISTS creator_exclusive_content(
 id TEXT PRIMARY KEY,
 creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 offer_id TEXT NOT NULL REFERENCES creator_offers(id) ON DELETE RESTRICT,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 3 AND 120),
 preview TEXT NOT NULL DEFAULT '' CHECK(length(preview)<=500),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 30000),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 published_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_exclusive_content_creator ON creator_exclusive_content(creator_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_exclusive_content_offer ON creator_exclusive_content(offer_id,status,published_at DESC);
CREATE TRIGGER IF NOT EXISTS trg_creator_exclusive_offer_owner_insert
BEFORE INSERT ON creator_exclusive_content
WHEN NOT EXISTS(SELECT 1 FROM creator_offers o WHERE o.id=NEW.offer_id AND o.creator_id=NEW.creator_id)
BEGIN SELECT RAISE(ABORT,'exclusive content offer must belong to its creator'); END;
CREATE TRIGGER IF NOT EXISTS trg_creator_exclusive_offer_owner_update
BEFORE UPDATE OF creator_id,offer_id ON creator_exclusive_content
WHEN NOT EXISTS(SELECT 1 FROM creator_offers o WHERE o.id=NEW.offer_id AND o.creator_id=NEW.creator_id)
BEGIN SELECT RAISE(ABORT,'exclusive content offer must belong to its creator'); END;


CREATE TRIGGER IF NOT EXISTS social_comment_replies_no_self_parent_insert
BEFORE INSERT ON social_comment_replies
WHEN NEW.parent_reply_id=NEW.id
BEGIN SELECT RAISE(ABORT,'a reply cannot parent itself'); END;
CREATE TRIGGER IF NOT EXISTS social_comment_replies_no_self_parent_update
BEFORE UPDATE OF parent_reply_id ON social_comment_replies
WHEN NEW.parent_reply_id=NEW.id
BEGIN SELECT RAISE(ABORT,'a reply cannot parent itself'); END;
CREATE TRIGGER IF NOT EXISTS social_comment_replies_no_cycle_update
BEFORE UPDATE OF parent_reply_id ON social_comment_replies
WHEN NEW.parent_reply_id IS NOT NULL AND EXISTS(
 WITH RECURSIVE descendants(id) AS (
  SELECT id FROM social_comment_replies WHERE parent_reply_id=OLD.id
  UNION ALL
  SELECT child.id FROM social_comment_replies child JOIN descendants d ON child.parent_reply_id=d.id
 )
 SELECT 1 FROM descendants WHERE id=NEW.parent_reply_id
)
BEGIN SELECT RAISE(ABORT,'reply nesting cannot create a cycle'); END;

-- Social commerce: saved products, collaborative collections, product Q&A and verified reviews.
CREATE TABLE IF NOT EXISTS market_saved_products(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,product_id)
);
CREATE INDEX IF NOT EXISTS idx_market_saved_user ON market_saved_products(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS market_collections(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 80),
 description TEXT NOT NULL DEFAULT '',
 visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','public')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_collections_owner ON market_collections(owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS market_collection_items(
 collection_id TEXT NOT NULL REFERENCES market_collections(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 added_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(collection_id,product_id)
);
CREATE INDEX IF NOT EXISTS idx_market_collection_items_product ON market_collection_items(product_id);
CREATE TABLE IF NOT EXISTS market_product_questions(
 id TEXT PRIMARY KEY,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 asker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 question TEXT NOT NULL CHECK(length(question) BETWEEN 8 AND 1000),
 answer TEXT,
 answered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 answered_at TEXT,
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_questions_product ON market_product_questions(product_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_questions_asker ON market_product_questions(asker_id,created_at DESC);
CREATE TABLE IF NOT EXISTS market_product_reviews(
 id TEXT PRIMARY KEY,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 order_id TEXT NOT NULL REFERENCES market_orders(id) ON DELETE CASCADE,
 reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 review TEXT NOT NULL DEFAULT '' CHECK(length(review)<=2000),
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(product_id,reviewer_id,order_id)
);
CREATE INDEX IF NOT EXISTS idx_market_reviews_product ON market_product_reviews(product_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_reviews_reviewer ON market_product_reviews(reviewer_id,created_at DESC);
CREATE TABLE IF NOT EXISTS market_review_helpful(
 review_id TEXT NOT NULL REFERENCES market_product_reviews(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(review_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_market_review_helpful_user ON market_review_helpful(user_id,created_at DESC);

-- Community events and RSVP participation.
CREATE TABLE IF NOT EXISTS community_events(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 starts_at TEXT NOT NULL,
 ends_at TEXT,
 timezone TEXT NOT NULL DEFAULT 'UTC',
 location TEXT NOT NULL DEFAULT '',
 meeting_url TEXT,
 capacity INTEGER CHECK(capacity IS NULL OR capacity>=2),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_events_schedule
 ON community_events(community_id,status,starts_at);
CREATE TABLE IF NOT EXISTS community_event_rsvps(
 event_id TEXT NOT NULL REFERENCES community_events(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('going','interested')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(event_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_event_rsvps_attendees
 ON community_event_rsvps(event_id,status,created_at);


-- Provider-independent public text posts. Blogger posts remain in their existing tables;
-- native posts have their own stable Testagram identity and idempotency boundary.
CREATE TABLE IF NOT EXISTS testagram_native_posts(
 id TEXT PRIMARY KEY,
 post_key TEXT NOT NULL UNIQUE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 300),
 content_html TEXT NOT NULL CHECK(length(content_html) BETWEEN 1 AND 100000),
 labels_json TEXT NOT NULL DEFAULT '[]',
 published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','deleted')),
 idempotency_key TEXT NOT NULL,
 payload_hash TEXT NOT NULL,
 UNIQUE(owner_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_testagram_native_posts_feed ON testagram_native_posts(status,published_at DESC,post_key);
CREATE INDEX IF NOT EXISTS idx_testagram_native_posts_owner ON testagram_native_posts(owner_id,published_at DESC);


-- YouTube is an external playback source, never a Testagram media-storage destination.
-- Persist only OAuth credentials and bounded API metadata. Never persist video bytes.
CREATE TABLE IF NOT EXISTS youtube_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  channel_title TEXT NOT NULL DEFAULT '',
  encrypted_refresh_token TEXT NOT NULL,
  granted_scopes TEXT NOT NULL,
  sync_enabled INTEGER NOT NULL DEFAULT 1 CHECK(sync_enabled IN (0,1)),
  connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_connections_channel ON youtube_connections(channel_id);

CREATE TABLE IF NOT EXISTS youtube_public_videos (
  video_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  canonical_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  channel_title TEXT NOT NULL DEFAULT '',
  published_at TEXT NOT NULL,
  thumbnail_url TEXT,
  privacy_status TEXT NOT NULL CHECK(privacy_status='public'),
  embeddable INTEGER NOT NULL CHECK(embeddable=1),
  made_for_kids INTEGER CHECK(made_for_kids IN (0,1)),
  is_testagram_upload INTEGER NOT NULL DEFAULT 0 CHECK(is_testagram_upload IN (0,1)),
  excluded_at TEXT,
  metadata_refreshed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_youtube_public_videos_feed ON youtube_public_videos(published_at DESC,video_id);
CREATE INDEX IF NOT EXISTS idx_youtube_public_videos_owner ON youtube_public_videos(owner_id,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_youtube_public_videos_refresh ON youtube_public_videos(metadata_refreshed_at);

CREATE TABLE IF NOT EXISTS youtube_sync_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  next_page_token TEXT,
  crawl_started_at TEXT,
  last_synced_at TEXT,
  last_error_code TEXT,
  lease_until TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS mobile_blogger_oauth_transactions (
 state_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 encrypted_code_verifier TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mobile_blogger_oauth_user ON mobile_blogger_oauth_transactions(user_id,expires_at);

-- Main-owned mobile OAuth handoff and revocable, rotating Testagram sessions.
CREATE TABLE IF NOT EXISTS mobile_auth_codes (
 code_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 code_challenge TEXT NOT NULL,
 redirect_uri TEXT NOT NULL CHECK(redirect_uri='testagram://oauth/callback'),
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mobile_auth_codes_expiry ON mobile_auth_codes(expires_at);
CREATE TABLE IF NOT EXISTS mobile_sessions (
 session_id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 access_token_hash TEXT NOT NULL UNIQUE,
 access_expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_mobile_sessions_user ON mobile_sessions(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mobile_sessions_access_expiry ON mobile_sessions(access_expires_at);
CREATE TABLE IF NOT EXISTS mobile_refresh_tokens (
 token_hash TEXT PRIMARY KEY,
 session_id TEXT NOT NULL REFERENCES mobile_sessions(session_id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 consumed_at INTEGER,
 revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_mobile_refresh_session ON mobile_refresh_tokens(session_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mobile_refresh_expiry ON mobile_refresh_tokens(expires_at);

-- Qualified social post views; repeated here for clean D1 initialization.
-- Privacy-preserving public post views.
-- Daily unique viewer hashes are short-lived; aggregate counts persist.
CREATE TABLE IF NOT EXISTS post_view_daily_counts (
  post_key TEXT NOT NULL,
  view_day TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  PRIMARY KEY (post_key, view_day)
);
CREATE INDEX IF NOT EXISTS idx_post_view_daily_counts_day
  ON post_view_daily_counts(view_day, post_key);
CREATE TABLE IF NOT EXISTS post_view_dedup (
  post_key TEXT NOT NULL,
  viewer_hash TEXT NOT NULL,
  view_day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (post_key, viewer_hash, view_day)
);
CREATE INDEX IF NOT EXISTS idx_post_view_dedup_created
  ON post_view_dedup(created_at);


-- Main-owned email/password authentication; raw passwords and raw verification/reset tokens are never stored.
CREATE TABLE IF NOT EXISTS email_auth_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 310000,
  status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK(status IN ('pending_verification','active','disabled')),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_auth_credentials_status
  ON email_auth_credentials(status,updated_at);
CREATE TABLE IF NOT EXISTS email_auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify_email','password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  code_hash TEXT,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_email_auth_tokens_user_purpose
  ON email_auth_tokens(user_id,purpose,expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_auth_tokens_email_purpose
  ON email_auth_tokens(email,purpose,expires_at DESC);
CREATE TABLE IF NOT EXISTS email_auth_consents (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  terms_version TEXT NOT NULL,
  privacy_version TEXT NOT NULL,
  age_confirmed_at TEXT NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Public legal content is versioned in D1 and rendered by the dynamic policy viewer.
CREATE TABLE IF NOT EXISTS legal_documents (
 slug TEXT PRIMARY KEY CHECK(slug IN ('privacy','terms','blogger-media-policy')),
 title TEXT NOT NULL,
 effective_date TEXT NOT NULL,
 version TEXT NOT NULL,
 content_html TEXT NOT NULL,
 published INTEGER NOT NULL DEFAULT 1 CHECK(published IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- Bounded retention indexes for ephemeral metadata only. These never index media bytes.
CREATE INDEX IF NOT EXISTS idx_media_upload_jobs_failed_retention
 ON media_upload_jobs(status,updated_at) WHERE status='failed' AND provider_post_id IS NULL AND provider_message_id IS NULL AND media_asset_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_blogger_media_sources_removed_retention
 ON blogger_media_sources(source_status,updated_at) WHERE source_status='removed';


-- Short-lived, single-use web Google OAuth transactions. State is stored only as a hash;
-- the PKCE verifier is encrypted with the stable APP_CRYPTO_SECRET-derived key.
CREATE TABLE IF NOT EXISTS google_oauth_transactions (
 state_hash TEXT PRIMARY KEY,
 encrypted_code_verifier TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_google_oauth_transactions_expiry ON google_oauth_transactions(expires_at);
