import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

class ProfileLinksSchemaTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)", ("profile-owner", "profile-owner-sub", "owner@testagram.site", 1, "Profile Owner"))

    def tearDown(self):
        self.db.close()

    def test_profile_details_persist_headline_pronouns_category_social_links_and_custom_fields(self):
        self.db.execute(
            "INSERT INTO member_profile_details(user_id,headline,pronouns,profile_category,profile_fields_json,social_links_json) VALUES(?,?,?,?,?,?)",
            ("profile-owner", "Engineer", "they/them", "Creator",
             '{"role":"Builder"}', '{"x":"https://x.com/member"}'),
        )
        row = self.db.execute(
            "SELECT headline,pronouns,profile_category,profile_fields_json,social_links_json FROM member_profile_details WHERE user_id=?",
            ("profile-owner",),
        ).fetchone()
        self.assertEqual(row, (
            "Engineer", "they/them", "Creator",
            '{"role":"Builder"}', '{"x":"https://x.com/member"}',
        ))

    def test_profile_update_route_validates_and_persists_complete_profile_fields(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        start = worker.index('p==="/api/profiles/link"&&r.method==="POST"')
        end = worker.index('if(p==="/api/profiles/lookup"', start)
        route = worker[start:end]
        for token in (
            "displayName?:string",
            "headline?:string",
            "pronouns?:string",
            "profileCategory?:string",
            "profileFields?:Record<string,string>",
            "socialLinks?:Record<string,string>",
            "profile_fields_json",
            "social_links_json",
            "b.socialLinks===undefined?parseProfileObject(existingDetails?.social_links_json)",
            "b.profileFields===undefined?parseProfileObject(existingDetails?.profile_fields_json)",
            "UPDATE users SET display_name=?",
            "avatarMediaAssetId",
            "coverMediaAssetId",
        ):
            self.assertIn(token, route)

    def test_profile_links_keep_order_and_enforce_unique_urls_and_positions(self):
        self.db.executemany("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", [
            ("link-one", "profile-owner", "Portfolio", "https://example.com/portfolio", 0),
            ("link-two", "profile-owner", "Channel", "https://example.com/channel", 1),
        ])
        self.assertEqual(self.db.execute("SELECT label FROM member_profile_links WHERE user_id=? ORDER BY position", ("profile-owner",)).fetchall(), [("Portfolio",), ("Channel",)])
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", ("link-dup-url", "profile-owner", "Duplicate", "https://example.com/portfolio", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", ("link-dup-position", "profile-owner", "Duplicate", "https://example.net", 1))

    def test_profile_branding_keeps_custom_avatar_separate_from_google_identity(self):
        self.db.execute("INSERT INTO member_profile_branding(user_id,avatar_url) VALUES(?,?)", ("profile-owner", "https://blogger.googleusercontent.com/custom-avatar.jpg"))
        self.assertEqual(self.db.execute("SELECT avatar_url FROM member_profile_branding WHERE user_id=?", ("profile-owner",)).fetchone()[0], "https://blogger.googleusercontent.com/custom-avatar.jpg")
        self.db.execute("DELETE FROM users WHERE id=?", ("profile-owner",))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM member_profile_branding").fetchone()[0], 0)

    def test_profile_avatar_write_is_limited_to_owned_uploaded_images(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        self.assertIn("Profile photos and covers must be selected from your verified Blogger image library.", worker)
        self.assertIn("EXISTS(SELECT 1 FROM connected_blogs cb WHERE cb.user_id=a.owner_id AND cb.blog_id=a.blog_id AND upper(cb.role) IN ('ADMIN','AUTHOR'))", worker)
        self.assertIn("a.owner_id=? AND a.storage_provider='blogger' AND a.mime_type LIKE 'image/%'", worker)
        self.assertIn("AND a.id=?", worker)
        self.assertIn("COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url", worker)

    def test_effective_avatar_flows_into_authenticated_actions_and_federated_actor(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        federation = (ROOT / "worker/federation.ts").read_text(encoding="utf-8")
        self.assertIn("COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url FROM sessions s JOIN users u", worker)
        self.assertIn("LEFT JOIN member_profile_branding pb ON pb.user_id=u.id WHERE s.id_hash=?", worker)
        self.assertIn("COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url", federation)
        self.assertIn("iconUrl: profile.avatar_url || undefined", federation)
        self.assertIn("COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url", worker)
        self.assertIn("COALESCE(pb.avatar_url,other.avatar_url) AS avatar_url", worker)
        self.assertIn("COALESCE(pb.avatar_url,u.avatar_url) AS creator_avatar", worker)
        member_ui = (ROOT / "src/member-pages.tsx").read_text(encoding="utf-8")
        self.assertIn("profile photo", member_ui)
        self.assertIn("member-cover-image", member_ui)
        self.assertIn("onError={()=>setFailed(true)}", member_ui)

    def test_profile_activity_resolves_blogger_native_and_public_youtube_posts(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        route = worker[worker.index('if(p==="/api/members/activity"'):worker.index('if((p==="/api/followers"')]
        self.assertIn("WITH profile_posts AS", route)
        self.assertIn("JOIN connected_blogs cb", route)
        self.assertIn("FROM testagram_native_posts p LEFT JOIN member_profile_controls c ON c.user_id=p.owner_id WHERE p.status='published'", route)
        self.assertIn("FROM youtube_public_videos p LEFT JOIN member_profile_controls c ON c.user_id=p.owner_id", route)
        self.assertEqual(route.count("access.follower_id=? AND access.followed_id=p.owner_id"), 3)
        self.assertIn(".bind(viewerId,viewerId,viewerId,targetId,viewerId,viewerId,limit+1,offset)", route)
        self.assertIn("JOIN profile_posts p ON p.post_key=c.post_key", route)
        self.assertIn("JOIN profile_posts p ON p.post_key=r.post_key", route)
        self.assertIn("c.status='visible'", route)
        self.assertIn("NOT EXISTS(SELECT 1 FROM user_blocks", route)

    def test_profile_connections_use_bounded_offset_pagination_and_block_filters(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        start = worker.index('if((p==="/api/followers"||p==="/api/following")&&r.method==="GET")')
        end = worker.index('if(p==="/api/blocks"', start)
        route = worker[start:end]
        self.assertIn('Number(u.searchParams.get("limit")||30)', route)
        self.assertIn('Math.min(100', route)
        self.assertIn('Number(u.searchParams.get("offset")||0)', route)
        self.assertEqual(route.count("LIMIT ? OFFSET ?"), 2)
        self.assertIn("limit+1,offset", route)
        self.assertIn("items.slice(0,limit)", route)
        self.assertIn("hasMore:items.length>limit", route)
        self.assertIn("NOT EXISTS(SELECT 1 FROM user_blocks", route)
        self.assertIn("This account keeps its connections private", route)

    def test_blocking_removes_both_follow_edges_and_pending_profile_requests(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        start = worker.index('if(p==="/api/blocks"')
        end = worker.index('if(p==="/api/pages/follow"', start)
        route = worker[start:end]
        self.assertIn("SELECT id FROM users WHERE id=?", route)
        self.assertIn("await e.DB.batch([", route)
        self.assertIn("INSERT OR IGNORE INTO user_blocks", route)
        self.assertIn("DELETE FROM follows WHERE (follower_id=? AND followed_id=?) OR (follower_id=? AND followed_id=?)", route)
        self.assertIn("DELETE FROM follow_requests WHERE (requester_id=? AND target_id=?) OR (requester_id=? AND target_id=?)", route)
        self.assertIn("DELETE FROM profile_follows", route)
        self.assertIn("DELETE FROM user_blocks WHERE blocker_id=? AND blocked_id=?", route)

    def test_private_member_profiles_hide_social_and_custom_details_from_unaccepted_viewers(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        start = worker.index('p==="/api/members"&&r.method==="GET"')
        end = worker.index('p==="/api/members/posts"&&r.method==="GET"', start)
        route = worker[start:end]
        self.assertIn("targetUserId===me?.id||!member.is_private||!!member.is_following", route)
        self.assertIn("profile_fields:canSeeBloggerIds?profileFields:{}", route)
        self.assertIn("social_links:canSeeBloggerIds?socialLinks:{}", route)

    def test_member_profile_posts_expose_safe_blogger_media_references(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        start = worker.index('p==="/api/members/posts"&&r.method==="GET"')
        end = worker.index('if(p==="/api/members/activity"&&r.method==="GET")', start)
        route = worker[start:end]
        self.assertIn("extractBloggerMediaReferences(String(row.html||\"\")", route)
        self.assertIn("parseBloggerMediaUrl(item.url)", route)
        self.assertIn("media_urls:", route)
        self.assertIn("'blogger' AS provider", route)
        self.assertIn("'testagram' AS provider", route)
        self.assertIn("'youtube' AS provider", route)

    def test_canonical_post_detail_unifies_sources_and_enforces_owner_visibility(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        start = worker.index('if(p==="/api/posts"&&r.method==="GET")')
        end = worker.index('if(p==="/api/posts"&&r.method==="POST")', start)
        route = worker[start:end]
        self.assertIn('u.searchParams.get("postKey")', route)
        self.assertIn("FROM blogger_public_posts p", route)
        self.assertIn("JOIN blogger_post_owners b", route)
        self.assertIn("JOIN connected_blogs cb", route)
        self.assertIn("FROM testagram_native_posts p", route)
        self.assertIn("p.status='published'", route)
        self.assertIn("FROM youtube_public_videos p", route)
        self.assertIn("p.privacy_status='public' AND p.embeddable=1", route)
        # Visibility policy is shared by canonical post detail and recursive comment handlers.
        visibility = worker[worker.index("async function checkSocialPostVisibility"):worker.index("type CachedBloggerToken")]
        self.assertIn("NOT EXISTS(SELECT 1 FROM user_blocks", visibility)
        self.assertIn("SELECT 1 FROM follows WHERE follower_id=? AND followed_id=?", visibility)
        self.assertIn("checkSocialPostVisibility(e.DB,postKey,viewerId)", route)
        self.assertIn("profiles:{id:row.owner_id", route)
        self.assertIn("media_urls:", route)
        self.assertIn("Post not found", route)

    def test_post_interaction_directory_filters_private_members_and_blocks(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        start = worker.index('if(p==="/api/post-interactions"&&r.method==="GET")')
        end = worker.index('if(p==="/api/reactions"&&r.method==="GET")', start)
        route = worker[start:end]
        self.assertIn('u.searchParams.get("postKey")', route)
        self.assertIn('["likes","reposts","quotes"]', route)
        self.assertIn("COALESCE(pc.is_private,0)=0 OR u.id=?", route)
        self.assertIn("EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=? AND f.followed_id=u.id)", route)
        self.assertIn("NOT EXISTS(SELECT 1 FROM user_blocks b", route)
        self.assertIn("FROM reactions r JOIN users u", route)
        self.assertIn("FROM reposts r JOIN users u", route)
        self.assertIn("FROM quote_posts q JOIN users u", route)
        self.assertIn("LIMIT ? OFFSET ?", route)
        self.assertEqual(route.count("limit+1,offset"), 3)
        self.assertIn("items.slice(0,limit)", route)
        self.assertIn("hasMore:items.length>limit", route)

    def test_profile_links_cascade_when_member_is_deleted(self):
        self.db.execute("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", ("link-cascade", "profile-owner", "Portfolio", "https://example.com", 0))
        self.db.execute("DELETE FROM users WHERE id=?", ("profile-owner",))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM member_profile_links").fetchone()[0], 0)

    def test_worker_exposes_authenticated_write_and_privacy_aware_read(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        self.assertIn('if(p==="/api/profile/links"&&r.method==="GET")', worker)
        self.assertIn('if(p==="/api/profile/links"&&r.method==="POST")', worker)
        self.assertIn('This profile is private', worker)
        self.assertIn('Add up to five profile links', worker)

if __name__ == "__main__":
    unittest.main()
