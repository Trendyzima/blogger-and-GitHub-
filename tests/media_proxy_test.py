import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
BLOGGER = (ROOT / "src" / "blogger.ts").read_text(encoding="utf-8")
DOCS = (ROOT / "docs" / "MEDIA_STORAGE.md").read_text(encoding="utf-8")


class BloggerVideoProxyTests(unittest.TestCase):
    def test_worker_proxy_validates_blogger_hosts_and_streams_ranges(self):
        start = WORKER.index("async function proxyBloggerVideo")
        end = WORKER.index("async function run(", start)
        helper = WORKER[start:end]
        for required in (
            "blogger.googleusercontent.com",
            "bp.blogspot.com",
            'redirect:"error"',
            'request.headers.get("Range")',
            'headers.set("Range",range)',
            '"content-range"',
            '"accept-ranges"',
            "new Response(upstream.body",
            "upstream.status!==206",
        ):
            self.assertIn(required, helper)
        self.assertNotIn("location:", helper)
        self.assertIn('cf:{cacheTtl:0}', helper)
        self.assertIn('"cache-control":"no-store"', helper)
        self.assertIn('"cloudflare-cdn-cache-control":"no-store"', helper)

    def test_worker_validates_partial_content_and_never_fakes_range_support(self):
        start = WORKER.index("async function proxyBloggerVideo")
        end = WORKER.index("async function run(", start)
        helper = WORKER[start:end]
        self.assertIn("if(range&&upstream.status!==206&&!(upstream.status===200&&ifRange))", helper)
        self.assertIn('contentRange.match(/^bytes ', helper)
        self.assertIn(r"^bytes \*\/\d+$", helper)
        self.assertIn('"accept-ranges":"bytes"', helper)
        self.assertIn('Number(match[2])<Number(match[1])', helper)
        self.assertIn('Number(match[1])!==Number(requestedStart[1])', helper)
        self.assertIn('responseHeaders.set("accept-ranges","bytes")', helper)
        self.assertIn('responseHeaders.set("content-range",contentRange)', helper)
        response_header_block = helper.split("const responseHeaders=new Headers(", 1)[1].split("return new Response", 1)[0]
        self.assertNotIn('"accept-ranges":"bytes"', response_header_block)
        self.assertIn("Blogger returned an invalid byte-range response", helper)

    def test_registered_video_delivery_has_no_redirect_response(self):
        start = WORKER.index('if(p.startsWith("/media/")&&r.method==="GET")')
        end = WORKER.index('if(p==="/api/upload"', start)
        route = WORKER[start:end]
        self.assertIn("return proxyBloggerVideo(r,asset.media_url,asset.mime_type)", route)
        self.assertNotIn("status:302", route)
        self.assertNotIn("location:asset.media_url", route)
        self.assertIn('cf:{cacheTtl:0}', route)
        self.assertIn('"cache-control":"no-store"', route)

    def test_blogger_feed_video_urls_use_the_testagram_worker(self):
        self.assertIn("function bloggerVideoProxyUrl", BLOGGER)
        self.assertIn("/media/proxy?url=", BLOGGER)
        self.assertIn("parseEntry(entry,apiBase)", BLOGGER)

    def test_media_contract_keeps_blogger_as_store_and_cloudflare_as_delivery(self):
        self.assertIn("Blogger is the canonical binary store for public media uploaded through Blogger", DOCS)
        self.assertIn("Cloudflare Worker", DOCS)
        self.assertIn("byte-range", DOCS)
        self.assertIn("disables Cloudflare edge/Cache API storage", DOCS)
        self.assertNotIn("playback redirects to Blogger", DOCS)
        self.assertNotIn("Video delivery redirects to the original Blogger URL", DOCS)


if __name__ == "__main__":
    unittest.main()
