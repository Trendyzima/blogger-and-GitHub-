import pathlib
import re
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class BloggerPublicFeedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        cls.frontend = (ROOT / "src/blogger.ts").read_text(encoding="utf-8")
        cls.app = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
        cls.app = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
        cls.schema = (ROOT / "worker/schema.sql").read_text(encoding="utf-8")

    def test_frontend_defaults_every_blogger_and_profile_request_to_blueski_api(self):
        self.assertIn('const API_BASE="https://api.blueski.top";', self.app)
        self.assertNotIn("import.meta.env.VITE_FLIXNET_API_URL", self.app)
        self.assertNotIn("api.flixnet.testagram.site", self.app)
        self.assertIn("apiBase={API_BASE}", self.app)

    def test_testagram_published_posts_are_indexed_and_feed_cache_invalidated(self):
        self.assertIn("INSERT INTO blogger_public_posts", self.worker)
        self.assertIn("String(result.content||b.content)", self.worker)
        self.assertIn("invalidateBloggerPublicPostsCache(r,ctx)", self.worker)
        self.assertIn('p==="/api/public/posts"', self.worker)

    def test_old_testagram_posts_are_backfilled_from_their_own_blogger_blog(self):
        self.assertIn("LEFT JOIN blogger_public_posts p ON p.post_key=b.post_key", self.worker)
        self.assertIn('bloggerApiUrl("blogs/"+encodeURIComponent(row.blog_id)+"/posts/"+encodeURIComponent(row.blogger_post_id)', self.worker)
        self.assertIn("JOIN connected_blogs cb ON cb.blog_id=b.blog_id AND cb.user_id=b.owner_id AND upper(cb.role) IN ('ADMIN','AUTHOR')", self.worker)
        self.assertIn("blogInfo?.isPrivate!==true", self.worker)
        self.assertGreaterEqual(self.worker.count('const blogKey=row.owner_id+":"+row.blog_id'), 3)
        self.assertNotIn("publicBlogs.get(row.blog_id)", self.worker)
        self.assertNotIn("publicBlogs.set(row.blog_id,blogCheck)", self.worker)
        self.assertIn('String(post.url||"")!==row.post_key', self.worker)
        self.assertIn('post.status==="DRAFT"', self.worker)

    def test_public_video_feed_is_blogger_only_and_repairs_stale_flags(self):
        route = self.worker.split('if(p==="/api/public/videos"&&r.method==="GET"){', 1)[1].split('if(p==="/api/public/blogger-video"', 1)[0]
        repair = self.worker.split("function schedulePublicVideoIndexRepair", 1)[1].split("type CachedPollCounts", 1)[0]
        self.assertIn("schedulePublicVideoIndexRepair(r,e,ctx)", route)
        self.assertNotIn("accessToken(row.owner_id,e)", route)
        self.assertIn("WHERE p.has_video=0 AND COALESCE(c.is_private,0)=0", repair)
        self.assertIn("!isBloggerVideoPost(post)", repair)
        self.assertIn("has_video=1 WHERE post_key=?", repair)
        self.assertIn("ctx.waitUntil(task)", repair)
        self.assertIn("'blogger' AS provider", route)
        self.assertNotIn("'youtube' AS provider", route)
        self.assertNotIn("youtube_public_videos", route)
        self.assertIn("ORDER BY p.published_at DESC,p.post_key DESC", route)
        self.assertIn("upper(cb.role) IN ('ADMIN','AUTHOR')", route)
        self.assertGreaterEqual(route.count("EXISTS(SELECT 1 FROM connected_blogs cb WHERE cb.user_id=p.owner_id AND cb.blog_id=p.blog_id"), 2)
        self.assertIn("p.has_video=1", route)
        self.assertNotIn("instr(lower(p.content_html)", route)
        self.assertIn("isBloggerVideoPost(post)", self.worker)

    def test_blogger_sync_uses_atomic_leases_and_bounded_retry_backoff(self):
        migration = (ROOT / "worker/migrations/20261218_blogger_sync_lease_retry.sql").read_text(encoding="utf-8")
        for column in ("lease_token", "lease_expires_at", "retry_after", "failure_count", "last_error_code"):
            self.assertIn("ADD COLUMN " + column, migration)
            self.assertIn(column, self.worker)
        self.assertIn("lease_token=excluded.lease_token", self.worker)
        self.assertIn("blogger_video_sync_state.retry_after IS NULL", self.worker)
        self.assertIn("blogger_sync_lease_lost", self.worker)
        self.assertIn("MIN(900,15*(1 << MIN(failure_count,6)))", self.worker)
        self.assertIn("WHERE user_id=? AND blog_id=? AND lease_token=?", self.worker)

        db = sqlite3.connect(":memory:")
        db.execute("""CREATE TABLE blogger_video_sync_state(
            user_id TEXT NOT NULL, blog_id TEXT NOT NULL, page_token TEXT,
            completed INTEGER NOT NULL DEFAULT 0, last_synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            crawl_started_at TEXT, PRIMARY KEY(user_id, blog_id))""")
        db.executescript(migration)
        claim = """INSERT INTO blogger_video_sync_state(user_id,blog_id,page_token,completed,last_synced_at,crawl_started_at,lease_token,lease_expires_at,retry_after,failure_count,last_error_code)
            VALUES(?,?,NULL,0,CURRENT_TIMESTAMP,NULL,?,datetime('now','+4 minutes'),NULL,0,NULL)
            ON CONFLICT(user_id,blog_id) DO UPDATE SET lease_token=excluded.lease_token,lease_expires_at=excluded.lease_expires_at
            WHERE (blogger_video_sync_state.lease_expires_at IS NULL OR datetime(blogger_video_sync_state.lease_expires_at)<=datetime('now'))
            AND (blogger_video_sync_state.retry_after IS NULL OR datetime(blogger_video_sync_state.retry_after)<=datetime('now'))"""
        self.assertEqual(db.execute(claim, ("member", "blog-1", "lease-a")).rowcount, 1)
        self.assertEqual(db.execute(claim, ("member", "blog-1", "lease-b")).rowcount, 0)
        db.execute("UPDATE blogger_video_sync_state SET lease_token=NULL,lease_expires_at=NULL,retry_after=datetime('now','+60 seconds') WHERE user_id='member' AND blog_id='blog-1'")
        self.assertEqual(db.execute(claim, ("member", "blog-1", "lease-c")).rowcount, 0)
        db.close()

    def test_private_profiles_are_excluded_from_public_post_feed(self):
        self.assertGreaterEqual(self.worker.count("COALESCE(c.is_private,0)=0"), 2)

    def test_public_feed_returns_member_identity_and_deduplicates_before_pagination(self):
        route = self.worker.split('if(p==="/api/public/posts"&&r.method==="GET"){', 1)[1].split('if(p==="/api/public/feed"', 1)[0]
        self.assertIn("u.display_name,COALESCE(NULLIF(pb.avatar_url,''),u.avatar_url) AS avatar_url,sp.blogger_profile_url", route)
        self.assertIn("LEFT JOIN member_profile_branding pb ON pb.user_id=u.id", route)
        self.assertIn("ROW_NUMBER() OVER(PARTITION BY post_key", route)
        self.assertIn("WHERE feed_rank=1 ORDER BY published_at DESC,post_key DESC LIMIT ? OFFSET ?", route)
        self.assertIn("COUNT(DISTINCT p.post_key)", route)
        self.assertIn("COALESCE(c.is_private,0)=0", route)
        self.assertIn("upper(cb.role) IN ('ADMIN','AUTHOR')", route)

    def test_home_feed_cursor_matches_the_twelve_post_refresh_page(self):
        self.assertIn("const [feedCursor,setFeedCursor]=React.useState(13)", self.app)
        refresh = self.app.split("const refresh=React.useCallback", 1)[1].split("const loadMoreFeed=", 1)[0]
        self.assertIn("loadBloggerFeedBatch(12,1,API_BASE)", refresh)
        self.assertIn("setFeedHasMore(r.hasMore)", refresh)

    def test_home_and_deep_links_use_the_backend_owned_all_creator_index(self):
        self.assertIn('"/api/public/posts?maxResults="', self.frontend)
        self.assertIn("loadTestagramPostsPage(pageSize,startIndex,apiBase)", self.frontend)
        self.assertIn("loadTestagramPostsPage(safeSize,safeStart,apiBase)", self.frontend)
        self.assertIn("loadPublicPosts", self.frontend)
        self.assertIn("refusing to substitute a single Blogger account.", self.frontend)
        self.assertNotIn("script.src=BLOG_URL", self.frontend)
        self.assertNotIn('"/api/public/feed?maxResults="', self.frontend)
        self.assertIn("loadPublicPosts(500,API_BASE)", self.app)
        self.assertIn('cache:"no-store"', self.frontend)

    def test_public_topics_filter_explicit_labels_and_use_generation_keyed_cache(self):
        self.assertIn("function generalAudienceTopicAllowed", self.worker)
        self.assertIn("generalAudienceTextAllowed(value)", self.worker)
        self.assertIn("horny|blowjobs?|handjobs?|puss(?:y|ies)", self.worker)
        self.assertIn('public-topics/generation-v1', self.worker)
        self.assertIn('cacheUrl.searchParams.set("generation",String(generation))', self.worker)
        self.assertNotIn('public-topics/v2', self.worker)
        self.assertIn("!generalAudienceTopicAllowed(name)", self.worker)
        self.assertIn("item.topic_name&&generalAudienceTopicAllowed(item.topic_name)", self.worker)
        self.assertIn('.filter((row:any)=>generalAudienceTopicAllowed(String(row.topic||"")))', self.worker)
        self.assertIn('typeof value==="string"&&generalAudienceTopicAllowed(value)', self.worker)

    def test_public_topic_filter_blocks_explicit_terms_and_keeps_safe_topics(self):
        base_line = next(line for line in self.worker.splitlines() if line.startswith("function generalAudienceTextAllowed"))
        topic_line = next(line for line in self.worker.splitlines() if line.startswith("function generalAudienceTopicAllowed"))
        base_pattern = re.search(r"!/(.*)/i\.test\(value\)", base_line).group(1)
        topic_pattern = re.search(r"&&!/(.*)/i\.test\(value\)", topic_line).group(1)

        def allowed(value):
            return not re.search(base_pattern, value, re.IGNORECASE) and not re.search(topic_pattern, value, re.IGNORECASE)

        for value in ("porn", "nudes", "18+", "Hot horny", "Hot blowjobs", "Fat pussy", "Ass ride", "hardcore f*ck"):
            self.assertFalse(allowed(value), value)
        for value in ("Kenya", "Breaking news", "Sports", "Education", "Assistance for creators"):
            self.assertTrue(allowed(value), value)

    def test_public_post_index_schema_and_ordering_index(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS blogger_public_posts", self.schema)
        self.assertIn("idx_blogger_public_posts_published", self.schema)
        db = sqlite3.connect(":memory:")
        db.executescript(self.schema)
        db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
                   ("public-user", "public-sub", "public@testagram.site", 1, "Public User"))
        db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
                   ("private-user", "private-sub", "private@testagram.site", 1, "Private User"))
        db.execute("INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)",
                   ("12345678901", "public-user", "Public", "https://public.blogspot.com", "owner"))
        db.execute("INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)",
                   ("12345678902", "private-user", "Private", "https://private.blogspot.com", "owner"))
        db.execute("INSERT INTO member_profile_controls(user_id,is_private) VALUES(?,?)", ("private-user", 1))
        db.execute("INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id,title) VALUES(?,?,?,?,?)",
                   ("https://public.blogspot.com/p/one.html", "public-user", "12345678901", "1", "Public post"))
        db.execute("INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id,title) VALUES(?,?,?,?,?)",
                   ("https://private.blogspot.com/p/two.html", "private-user", "12345678902", "2", "Private post"))
        db.execute("INSERT INTO blogger_public_posts(post_key,owner_id,blog_id,blogger_post_id,title,content_html,published_at) VALUES(?,?,?,?,?,?,?)",
                   ("https://public.blogspot.com/p/one.html", "public-user", "12345678901", "1", "Public post", "<p>Visible</p>", "2026-12-07T10:00:00Z"))
        db.execute("INSERT INTO blogger_public_posts(post_key,owner_id,blog_id,blogger_post_id,title,content_html,published_at) VALUES(?,?,?,?,?,?,?)",
                   ("https://private.blogspot.com/p/two.html", "private-user", "12345678902", "2", "Private post", "<p>Hidden</p>", "2026-12-07T11:00:00Z"))
        rows = db.execute("""SELECT p.post_key FROM blogger_public_posts p
            JOIN users u ON u.id=p.owner_id
            LEFT JOIN member_profile_controls c ON c.user_id=u.id
            WHERE COALESCE(c.is_private,0)=0 ORDER BY p.published_at DESC""").fetchall()
        self.assertEqual(rows, [("https://public.blogspot.com/p/one.html",)])
        db.close()


if __name__ == "__main__":
    unittest.main()
