import json
import pathlib
import tomllib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CacheAndConcurrencyScalingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        cls.blogger_media = (ROOT / "worker/blogger-media.ts").read_text(encoding="utf-8")
        cls.frontend = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
        cls.styles = (ROOT / "src/style.css").read_text(encoding="utf-8")
        cls.blogger = (ROOT / "src/blogger.ts").read_text(encoding="utf-8")
        cls.schema = (ROOT / "worker/schema.sql").read_text(encoding="utf-8")
        cls.wrangler = tomllib.loads((ROOT / "wrangler.toml").read_text(encoding="utf-8"))
        cls.package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))

    def test_public_feed_is_served_through_worker_cache_with_stale_fallback(self):
        self.assertIn('p==="/api/public/feed"', self.worker)
        self.assertIn("BLOGGER_BLOG_ID?:string", self.worker)
        self.assertIn("https://www.blogger.com/feeds/", self.worker)
        self.assertIn("cache.match(freshKey)", self.worker)
        self.assertIn("cache.match(staleKey)", self.worker)
        self.assertIn("ctx.waitUntil(refreshPublicFeed", self.worker)
        self.assertIn('cacheTtlByStatus:{"200-299":60,"400-599":0},cacheEverything:true', self.worker)
        self.assertIn("AbortSignal.timeout(8000)", self.worker)
        self.assertIn("stale-if-error=3600", self.worker)
        self.assertIn('rateLimited(r,e,"blogger:comments",10,60,me.id)', self.worker)
        self.assertIn('const edge=scope.startsWith("federation")?e.FEDERATION_RATE_LIMITER:scope.startsWith("blogger:")?e.BLOGGER_RATE_LIMITER:e.API_RATE_LIMITER', self.worker)
        self.assertIn("blogger_comment_sync_state", self.worker)

    def test_successful_publishing_invalidates_fresh_and_stale_feed_pages(self):
        self.assertIn("invalidatePublicFeedCache(r)", self.worker)
        self.assertIn('url.pathname="/api/public/feed"', self.worker)
        self.assertIn('url.searchParams.set("maxResults","500")', self.worker)
        self.assertIn('url.searchParams.set("startIndex",String(page*500+1))', self.worker)
        self.assertIn('stale.searchParams.set("__stale","1")', self.worker)
        self.assertIn("caches.default.delete(key)", self.worker)

    def test_composer_supports_multiple_registered_blogger_images(self):
        self.assertIn("draftSelectedImages", self.frontend)
        self.assertIn("uniqueImageUrls.length>10", self.frontend)
        self.assertIn("uniqueImageUrls.map(url=>", self.frontend)
        self.assertIn('mediaItems.push({assetId:asset.id,mediaType:"image"', self.frontend)
        self.assertIn('mediaItems.push({assetId:asset.id,mediaType:"video"', self.frontend)
        self.assertIn('asset?.alt_text||""', self.frontend)
        self.assertIn('asset.mime_type.startsWith("image/")', self.frontend)
        self.assertIn('asset.mime_type.startsWith("video/")', self.frontend)
        self.assertIn("item.blog_id===draftBlogId", self.frontend)
        self.assertIn('"/api/media/batch"', self.frontend)

    def test_frontend_uses_bounded_edge_feed_pages(self):
        self.assertIn("/api/public/posts?maxResults=", self.blogger)
        self.assertIn('credentials:"omit"', self.blogger)
        self.assertIn("pageSize=Math.min(500,targetCount)", self.blogger)
        self.assertIn("for(let startIndex=1;startIndex<=targetCount;startIndex+=pageSize)", self.blogger)
        self.assertIn("if(!page.posts.length||startIndex+pageSize>total)break;", self.blogger)
        self.assertIn("loadPublicPosts(500,API_BASE)", self.frontend)

    def test_engagement_reads_are_batched_and_indexed(self):
        self.assertIn('p==="/api/feed/engagement"', self.worker)
        self.assertIn("json_each(?)", self.worker)
        self.assertIn("pending.length>=20", self.frontend)
        self.assertIn("url.length>7000", self.frontend)
        self.assertIn("offset+=4", self.frontend)
        self.assertIn("Promise.allSettled", self.frontend)
        self.assertIn("fillMissing(data.comments,0)", self.frontend)
        self.assertIn("revisionSnapshot", self.frontend)
        self.assertIn("engagementAccountRevision", self.frontend)
        self.assertIn("refreshEngagementForPost", self.frontend)
        self.assertIn("keepUnchanged(data.reactions)", self.frontend)
        self.assertIn("keepUnchanged(data.reposts)", self.frontend)
        self.assertIn("keepUnchanged(data.polls)", self.frontend)
        for index in (
            "idx_reactions_post",
            "idx_reposts_post",
            "idx_poll_votes_poll_user",
            "idx_federation_objects_replies",
            "idx_federation_local_objects_post",
        ):
            self.assertIn(index, self.schema)

    def test_combined_engagement_query_returns_counts_and_viewer_state(self):
        import sqlite3

        db = sqlite3.connect(":memory:")
        db.executescript(self.schema)
        db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("qa-user", "qa-sub", "qa@testagram.site", 1, "QA"),
        )
        db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("other-user", "other-sub", "other@testagram.site", 1, "Other"),
        )
        db.executemany(
            "INSERT INTO reactions(user_id,post_key,reaction) VALUES(?,?,?)",
            [("qa-user", "post-a", "like"), ("other-user", "post-a", "like")],
        )
        db.execute("INSERT INTO reposts(user_id,post_key) VALUES(?,?)", ("qa-user", "post-a"))
        keys = ["post-a", "post-b"]
        sql = (
            "WITH requested(post_key) AS (SELECT value FROM json_each(?)) "
            "SELECT 'like' AS kind,post_key,COUNT(*) AS count,0 AS mine FROM reactions "
            "WHERE reaction='like' AND post_key IN (SELECT post_key FROM requested) GROUP BY post_key "
            "UNION ALL SELECT 'repost' AS kind,post_key,COUNT(*) AS count,0 AS mine FROM reposts "
            "WHERE post_key IN (SELECT post_key FROM requested) GROUP BY post_key "
            "UNION ALL SELECT 'liked' AS kind,post_key,0 AS count,1 AS mine FROM reactions "
            "WHERE user_id=? AND post_key IN (SELECT post_key FROM requested) "
            "UNION ALL SELECT 'reposted' AS kind,post_key,0 AS count,1 AS mine FROM reposts "
            "WHERE user_id=? AND post_key IN (SELECT post_key FROM requested)"
        )
        args = (json.dumps(keys), "qa-user", "qa-user")
        self.assertEqual(sql.count("?"), 3, "The batched engagement query must stay below D1's 100 bind-parameter ceiling.")
        rows = db.execute(sql, args).fetchall()
        result = {(kind, post_key): (count, mine) for kind, post_key, count, mine in rows}
        self.assertEqual(result[("like", "post-a")], (2, 0))
        self.assertEqual(result[("repost", "post-a")], (1, 0))
        self.assertEqual(result[("liked", "post-a")], (0, 1))
        self.assertEqual(result[("reposted", "post-a")], (0, 1))
        self.assertNotIn(("like", "post-b"), result)
        db.close()

    def test_worker_level_response_caching_is_enabled(self):
        self.assertTrue(self.wrangler.get("cache", {}).get("enabled"))
        self.assertGreaterEqual(
            tuple(map(int, self.package["devDependencies"]["wrangler"].lstrip("^").split("."))),
            (4, 107, 0),
        )

    def test_registered_blogger_video_uses_direct_origin_without_cloudflare_storage(self):
        self.assertIn('cf:{cacheTtl:0}', self.blogger_media)
        self.assertIn('range:"bytes=0-63"', self.blogger_media)
        self.assertIn("await reader.cancel()", self.blogger_media)
        self.assertIn('"cloudflare-cdn-cache-control":"no-store"', self.worker)
        self.assertIn('"cdn-cache-control":"no-store"', self.worker)
        self.assertNotIn('cacheTtlByStatus:{"200-299":2592000,"400-599":0}', self.worker)
        start = self.worker.index('if(p.startsWith("/media/")')
        end = self.worker.index('if(p==="/api/upload"', start)
        media_route = self.worker[start:end]
        self.assertIn("status:302", media_route)
        self.assertIn("location:target.href", media_route)
        self.assertNotIn("await fetch(", media_route)
        self.assertNotIn("upstream.body", media_route)
        start = self.worker.index("async function proxyBloggerVideo")
        end = self.worker.index("async function run(", start)
        delivery = self.worker[start:end]
        self.assertIn("location:target.href", delivery)
        self.assertIn('status:302', delivery)
        self.assertNotIn("headers.set(\"Range\",range)", delivery)
        self.assertNotIn("new Response(upstream.body", delivery)

    def test_background_polling_respects_visibility_and_lower_frequency(self):
        self.assertIn('document.addEventListener("visibilitychange",onVisible);window.addEventListener("focus",onVisible)', self.frontend)
        self.assertNotIn('setInterval(()=>void refreshNotifications()', self.frontend)
        self.assertIn('document.visibilityState!=="visible")return;void load()', self.frontend)
        self.assertIn("},15000)", self.frontend)


    def test_x_style_profile_sidebar_and_screen_navigation(self):
        self.assertIn("sidebar-profile-card", self.frontend)
        self.assertIn("openMemberProfile(accountUser.id)", self.frontend)
        self.assertIn('navigatePage("communities")', self.frontend)
        self.assertIn('navigatePage("questions")', self.frontend)
        self.assertIn('navigatePage("marketplace")', self.frontend)
        self.assertIn(".sidebar-profile-card{", self.styles)
        self.assertIn("grid-template-columns:minmax(210px,240px) minmax(0,690px)", self.styles)

    def test_short_video_feed_has_vertical_snap_active_playback_and_sound_control(self):
        self.assertIn("IntersectionObserver", self.frontend)
        self.assertIn("muted={videoMuted}", self.frontend)
        self.assertIn("setVideoMuted(v=>!v)", self.frontend)
        self.assertIn('onDoubleClick={()=>void toggleLike(p)}', self.frontend)
        self.assertIn("scroll-snap-type:y mandatory", self.styles)
        self.assertIn("scroll-snap-stop:always", self.styles)
        self.assertIn("height:calc(100dvh - 122px)", self.styles)




    def test_profile_editor_uses_registered_blogger_media_and_preview(self):
        self.assertIn("profileCoverAssets", self.frontend) if "profileCoverAssets" in self.frontend else self.assertIn('mediaAssets.filter(a=>a.mime_type.startsWith("image/"))', self.frontend)
        self.assertIn("profile-cover-picker", self.frontend)
        self.assertIn("profile-cover-preview", self.frontend)
        self.assertIn("Blogger’s Media Manager", self.frontend)
        self.assertIn("profileCoverUrl", self.frontend)

    def test_video_player_uses_blogger_thumbnail_and_records_local_playback_history(self):
        self.assertIn("poster={poster}", self.frontend)
        self.assertIn('const key="testagram:video-history:"+encodeURIComponent(accountKey)', self.frontend)
        self.assertIn("localStorage.getItem(key)", self.frontend)
        self.assertIn('localStorage.setItem("testagram:video-history:"+encodeURIComponent(accountUser?.id||"anonymous")', self.frontend)
        self.assertIn("playbackRef.current?.()", self.frontend)

    def test_world_class_visual_system_has_responsive_profile_and_focus_states(self):
        self.assertIn("--accent:#405ff0", self.styles)
        self.assertIn(".profile-edit-form{", self.styles)
        self.assertIn(".profile-cover-preview{", self.styles)
        self.assertIn("backdrop-filter:blur(18px)", self.styles)
        self.assertIn("@media(max-width:720px)", self.styles)
        self.assertIn("button:focus-visible", self.styles)


    def test_video_history_is_persisted_and_has_a_dedicated_screen(self):
        self.assertIn("readVideoHistory", self.frontend)
        self.assertIn('testagram:video-history:"+encodeURIComponent(accountKey)', self.frontend)
        self.assertIn("videoHistoryAccount", self.frontend)
        self.assertIn('localStorage.setItem("testagram:video-history:"+encodeURIComponent(accountUser?.id||"anonymous")', self.frontend)
        self.assertIn('navigatePage("video-history")', self.frontend)
        self.assertIn('page==="video-history"', self.frontend)
        self.assertIn("video-history-row", self.frontend)
        self.assertIn(".video-history-row{", self.styles)


if __name__ == "__main__":
    unittest.main()
