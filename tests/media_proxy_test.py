import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
BLOGGER = (ROOT / "src" / "blogger.ts").read_text(encoding="utf-8")
DOCS = (ROOT / "docs" / "MEDIA_STORAGE.md").read_text(encoding="utf-8")


class BloggerVideoProxyTests(unittest.TestCase):
    def test_worker_proxy_validates_blogger_hosts_and_redirects_directly(self):
        start = WORKER.index("async function proxyBloggerVideo")
        end = WORKER.index("async function run(", start)
        helper = WORKER[start:end]
        for required in (
            "blogger.googleusercontent.com",
            "bp.blogspot.com",
            'target.protocol!=="https:"',
            "target.username",
            "target.password",
            "target.port",
            'status:302',
            "location:target.href",
            '"cache-control":"no-store"',
            '"referrer-policy":"no-referrer"',
        ):
            self.assertIn(required, helper)
        self.assertNotIn("await fetch(", helper)
        self.assertNotIn("new Response(upstream.body", helper)
        self.assertIn("target.hash=\"\"", helper)

    def test_worker_never_relays_video_bytes_or_fakes_range_support(self):
        start = WORKER.index("async function proxyBloggerVideo")
        end = WORKER.index("async function run(", start)
        helper = WORKER[start:end]
        self.assertIn("status:302", helper)
        self.assertIn("location:target.href", helper)
        self.assertNotIn('request.headers.get("Range")', helper)
        self.assertNotIn('"accept-ranges":"bytes"', helper)
        self.assertNotIn('"content-range"', helper)
        self.assertNotIn("upstream.body", helper)

    def test_registered_media_redirects_to_blogger_without_relaying_binaries(self):
        start = WORKER.index('if(p.startsWith("/media/")')
        end = WORKER.index('if(p==="/api/upload"', start)
        route = WORKER[start:end]
        self.assertIn("parseBloggerMediaUrl(asset.media_url)", route)
        self.assertIn("parseBloggerNativeVideoEmbedUrl(asset.media_url)", route)
        self.assertIn("status:302", route)
        self.assertIn("location:target.href", route)
        self.assertIn("a.storage_provider AS asset_storage_provider", WORKER)\n        self.assertIn("storage_provider:row.asset_storage_provider", WORKER)
        self.assertNotIn("await fetch(", route)
        self.assertNotIn("upstream.body", route)
        self.assertNotIn("proxyBloggerVideo", route)

    def test_native_blogger_player_tokens_are_never_cached(self):
        start = WORKER.index('if(p==="/api/public/blogger-video"&&r.method==="GET"){')
        end = WORKER.index('if(p==="/api/public/posts"&&r.method==="GET"){', start)
        route = WORKER[start:end]
        self.assertIn('"cache-control":"no-store"', route)
        self.assertIn('"cloudflare-cdn-cache-control":"no-store"', route)
        self.assertNotIn("caches.default.match", route)
        self.assertNotIn("caches.default.put", route)
        self.assertNotIn("max-age=60", route)

    def test_blogger_feed_video_urls_use_direct_blogger_cdn_delivery(self):
        self.assertIn("function bloggerVideoDeliveryUrl", BLOGGER)
        self.assertIn("return url.href", BLOGGER)
        self.assertIn('host==="blogger.googleusercontent.com"', BLOGGER)
        self.assertIn('host==="bp.blogspot.com"', BLOGGER)
        self.assertNotIn("/media/proxy?url=", BLOGGER)
        self.assertIn("parseEntry(entry,apiBase)", BLOGGER)

    def test_media_contract_keeps_video_bytes_on_blogger_cdn(self):
        self.assertIn("Blogger remains the canonical binary host for public images and videos uploaded through each member’s own Blogger editor", DOCS)
        self.assertIn("Cloudflare Worker", DOCS)
        self.assertIn("byte ranges", DOCS)
        self.assertIn("directly from the creator's Blogger CDN", DOCS)
        self.assertIn("without a Worker byte proxy", DOCS)


if __name__ == "__main__":
    unittest.main()
