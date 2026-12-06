import json
import pathlib
import tomllib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CacheAndConcurrencyScalingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        cls.frontend = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
        cls.blogger = (ROOT / "src/blogger.ts").read_text(encoding="utf-8")
        cls.schema = (ROOT / "worker/schema.sql").read_text(encoding="utf-8")
        cls.wrangler = tomllib.loads((ROOT / "wrangler.toml").read_text(encoding="utf-8"))
        cls.package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))

    def test_public_feed_is_served_through_worker_cache_with_stale_fallback(self):
        self.assertIn('p==="/api/public/feed"', self.worker)
        self.assertIn("cache.match(freshKey)", self.worker)
        self.assertIn("cache.match(staleKey)", self.worker)
        self.assertIn("ctx.waitUntil(refreshPublicFeed", self.worker)
        self.assertIn('cacheTtlByStatus:{"200-299":60,"400-599":0},cacheEverything:true', self.worker)
        self.assertIn("AbortSignal.timeout(8000)", self.worker)
        self.assertIn("stale-if-error=3600", self.worker)

    def test_frontend_uses_bounded_edge_feed_pages(self):
        self.assertIn("/api/public/feed?maxResults=", self.blogger)
        self.assertIn('credentials:"omit"', self.blogger)
        self.assertIn("pageSize=Math.min(100,targetCount)", self.blogger)
        self.assertIn("Math.min(first.total,targetCount)", self.blogger)
        self.assertIn("loadBloggerFeed(500,API_BASE)", self.frontend)

    def test_engagement_reads_are_batched_and_indexed(self):
        self.assertIn('p==="/api/feed/engagement"', self.worker)
        self.assertIn("setReactionState(d.reactions||{})", self.frontend)
        self.assertIn("setRepostState(d.reposts||{})", self.frontend)
        self.assertIn("setPollState(d.polls||{})", self.frontend)
        for index in (
            "idx_reactions_post",
            "idx_reposts_post",
            "idx_poll_votes_poll_user",
            "idx_federation_objects_replies",
            "idx_federation_local_objects_post",
        ):
            self.assertIn(index, self.schema)

    def test_worker_level_response_caching_is_enabled(self):
        self.assertTrue(self.wrangler.get("cache", {}).get("enabled"))
        self.assertGreaterEqual(
            tuple(map(int, self.package["devDependencies"]["wrangler"].lstrip("^").split("."))),
            (4, 107, 0),
        )

    def test_media_is_cached_as_immutable_blogger_content(self):
        self.assertIn("max-age=86400, immutable", self.worker)
        self.assertIn("max-age=2592000, immutable", self.worker)
        self.assertIn("await cache.put(cacheKey,redirect.clone())", self.worker)

    def test_background_polling_respects_visibility_and_lower_frequency(self):
        self.assertIn('document.visibilityState==="visible")void refreshNotifications()},60000)', self.frontend)
        self.assertIn('document.visibilityState!=="visible")return;void load()', self.frontend)
        self.assertIn("},15000)", self.frontend)


if __name__ == "__main__":
    unittest.main()
