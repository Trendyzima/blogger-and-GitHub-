"""Guard explicit Main Worker GET route inventory against silent omissions."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER = ROOT / "worker" / "index.ts"
INVENTORY = ROOT / "docs" / "FUSION_GET_HEAD_CACHE_POLICY_INVENTORY.md"
DELEGATED = {
    "worker/federation.ts": ["/api/federation/instances", "/api/federation/resolve", "/.well-known/nodeinfo", "/nodeinfo/2.0", "/.well-known/webfinger", "/api/federation/settings", "/api/federation/media/import-status", "/api/federation/discovery", "/api/federation/follow-requests", "/api/federation/published", "/api/federation/feed"],
    "worker/advertising.ts": ["/api/advertising/review/queue", "/api/advertising/advertisers", "/api/advertising/campaigns"],
    "worker/advertiser-funding.ts": ["/api/advertising/funding"],
    "worker/ad-delivery.ts": ["/api/advertising/delivery/slot", "/api/advertising/delivery/click"],
    "worker/email-auth.ts": ["/api/auth/capabilities"],
}

ROUTE_ROW = re.compile(
    r"^\|\s*\x60(?P<route>[^\x60]+)\x60\s*\|\s*(?P<method>GET(?:, HEAD)?)\s*\|\s*"
    r"(?P<policy>Shared-cacheable|Conditionally cacheable|Private / no-store)",
    re.MULTILINE,
)


class GetHeadCachePolicyInventoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = WORKER.read_text(encoding="utf-8")
        cls.inventory = INVENTORY.read_text(encoding="utf-8")
        cls.rows = ROUTE_ROW.findall(cls.inventory)
        cls.documented_routes = {route for route, _, _ in cls.rows}

    def test_every_literal_get_guard_is_classified(self):
        guarded_routes = set()
        for line in self.worker.splitlines():
            if re.search(r'\b(?:r|request)\.method\s*===?\s*["\x27]GET["\x27]', line):
                guarded_routes.update(re.findall(r'\bp\s*===\s*"([^"]+)"', line))
        missing = sorted(guarded_routes - self.documented_routes)
        self.assertFalse(
            missing,
            "GET route guards missing from cache-policy inventory: " + ", ".join(missing),
        )

    def test_every_inventory_row_has_an_explicit_policy(self):
        self.assertTrue(self.rows, "cache-policy inventory contains no route rows")
        for route, method, policy in self.rows:
            with self.subTest(route=route, method=method):
                self.assertIn(method, {"GET", "GET, HEAD"})
                self.assertIn(
                    policy,
                    {"Shared-cacheable", "Conditionally cacheable", "Private / no-store"},
                )

    def test_delegated_get_routes_are_in_inventory(self):
        for relative, routes in DELEGATED.items():
            source = (ROOT / relative).read_text(encoding="utf-8")
            for route in routes:
                with self.subTest(source=relative, route=route):
                    self.assertIn(route, source, "delegated route disappeared or moved")
                    self.assertIn(route, self.documented_routes, "delegated GET route lacks cache policy")

    def test_dynamic_delegated_regex_routes_are_classified(self):
        required = {
            "/ap/actors/{id}[/{collection}]",
            "/api/advertising/campaigns/{id}/creatives",
            "/api/advertising/campaigns/{id}/budget",
            "/api/advertising/campaigns/{id}/billing-preview",
            "/api/advertising/campaigns/{id}/placements",
            "/v1/relay/jobs/{jobId}/execution",
        }
        self.assertTrue(required.issubset(self.documented_routes),
                        "dynamic delegated routes missing: " + ", ".join(sorted(required - self.documented_routes)))

    def test_head_media_routes_have_explicit_no_store_policy(self):
        self.assertIn('r.method==="HEAD"', self.worker)
        for route in ("/media/{assetId}", "/media/proxy?url=..."):
            with self.subTest(route=route):
                self.assertIn(route, self.documented_routes)
                row = next(row for row in self.rows if row[0] == route)
                self.assertEqual(row[1], "GET, HEAD")
                self.assertEqual(row[2], "Private / no-store")

    def test_dynamic_story_and_media_routes_are_explicitly_classified(self):
        required = {
            "/api/stories/{id}",
            "/api/stories/{id}/viewers",
            "/media/{assetId}",
            "/media/proxy?url=...",
        }
        self.assertTrue(
            required.issubset(self.documented_routes),
            "dynamic GET/HEAD routes missing: "
            + ", ".join(sorted(required - self.documented_routes)),
        )



    def test_source_scan_covers_compound_get_head_guards_across_worker_modules(self):
        source_files = sorted((ROOT / "worker").rglob("*.ts"))
        discovered = set()
        for source_path in source_files:
            lines = source_path.read_text(encoding="utf-8").splitlines()
            for index, line in enumerate(lines):
                if not re.search(r"\b(?:GET|HEAD)\b", line):
                    continue
                # Keep discovery on the same guard expression. A wide
                # context window can incorrectly associate a neighbouring POST
                # route with an unrelated GET branch.
                # Split OR branches so a neighbouring POST alternative does
                # not get misclassified merely because another alternative is GET.
                for branch in line.split("||"):
                    if not re.search(r"""(?:method|\.method)\s*(?:===|==)\s*["'](?:GET|HEAD)["']|["'](?:GET|HEAD)["']\s*(?:===|==)\s*(?:method|\.method)""", branch):
                        continue
                    discovered.update(re.findall(
                        r"""\b(?:p|path|pathname)\s*===?\s*["']([^"']+)["']""",
                        branch,
                    ))
        missing = sorted(discovered - self.documented_routes)
        self.assertFalse(
            missing,
            "compound/delegated GET/HEAD guards missing from inventory: " + ", ".join(missing),
        )

    def test_effective_json_default_is_private_and_never_public_by_inheritance(self):
        match = re.search(
            r"""const\s+json\s*=\s*\(x:unknown,status=200\)=>new Response\(JSON\.stringify\(x\),\{status,headers:\{([^}]+)\}\}\)""",
            self.worker,
        )
        self.assertIsNotNone(match, "JSON response helper must remain discoverable")
        headers = match.group(1)
        self.assertRegex(headers, r"""["']cache-control["']\s*:\s*["']no-store["']""")
        self.assertNotRegex(headers, r"public|max-age\s*=")


    def test_effective_media_get_head_redirect_and_error_headers_are_no_store(self):
        proxy_start = self.worker.index("if(p===\"/media/proxy\"")
        asset_start = self.worker.index("if(p.startsWith(\"/media/\")", proxy_start)
        upload_start = self.worker.index("if(p===\"/api/upload\"", asset_start)
        proxy_route = self.worker[proxy_start:asset_start]
        asset_route = self.worker[asset_start:upload_start]
        self.assertIn('r.method==="GET"||r.method==="HEAD"', proxy_route)
        self.assertIn('r.method==="GET"||r.method==="HEAD"', asset_route)
        self.assertIn('"cache-control":"no-store"', proxy_route)
        self.assertIn('"cache-control":"no-store"', asset_route)
        self.assertIn('"cloudflare-cdn-cache-control":"no-store"', asset_route)
        self.assertIn('headers.set("cloudflare-cdn-cache-control","no-store")', self.worker)
        self.assertIn('headers.set("x-blueski-worker-execution-id",crypto.randomUUID())', self.worker)


    def test_dynamic_get_regex_routes_are_derived_from_delegated_source(self):
        source_checks = [
            (
                "worker/index.ts",
                r'p.match(/^\/api\/stories\/[A-Za-z0-9_-]{1,128}$/)&&r.method==="GET"',
                "/api/stories/{id}",
                'r.method==="GET"',
            ),
            (
                "worker/index.ts",
                r'p.match(/^\/api\/stories\/[A-Za-z0-9_-]{1,128}\/viewers$/)&&r.method==="GET"',
                "/api/stories/{id}/viewers",
                'r.method==="GET"',
            ),
            (
                "worker/federation.ts",
                r'const actorMatch = /^\/ap\/actors\/([A-Za-z0-9_-]{8,128})(?:\/(inbox|outbox|followers|following))?$/.exec(path);',
                "/ap/actors/{id}[/{collection}]",
                'request.method === "GET"',
            ),
            (
                "worker/federation.ts",
                r'const match = url.pathname.match(/^\/v1\/relay\/jobs\/([A-Za-z0-9_-]{1,128})\/(execution|ack)$/);',
                "/v1/relay/jobs/{jobId}/execution",
                'action === "execution" ? "GET" : "POST"',
            ),
            (
                "worker/advertising.ts",
                r'const creativesMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/creatives$/);',
                "/api/advertising/campaigns/{id}/creatives",
                'if(method==="GET")',
            ),
            (
                "worker/advertising.ts",
                r'const campaignBudgetMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/budget$/);',
                "/api/advertising/campaigns/{id}/budget",
                'campaignBudgetMatch&&method==="GET"',
            ),
            (
                "worker/advertising.ts",
                r'const billingPreviewMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/billing-preview$/);',
                "/api/advertising/campaigns/{id}/billing-preview",
                'billingPreviewMatch&&method==="GET"',
            ),
            (
                "worker/ad-delivery.ts",
                r'const match=new URL(request.url).pathname.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/placements$/);',
                "/api/advertising/campaigns/{id}/placements",
                'if(request.method==="GET")',
            ),
        ]
        for relative, source_snippet, route, get_guard in source_checks:
            source = (ROOT / relative).read_text(encoding="utf-8")
            with self.subTest(source=relative, route=route):
                self.assertIn(source_snippet, source, "dynamic route source changed or disappeared")
                start = source.index(source_snippet)
                self.assertIn(get_guard, source[start:start + 1800], "GET handler no longer follows this regex route")
                self.assertIn(route, self.documented_routes, "source-derived dynamic GET route lacks a policy row")


    def test_delegated_json_helpers_and_outer_wrapper_keep_effective_no_store_defaults(self):
        for relative, helper in (
            ("worker/advertising.ts", 'function reply(body:unknown,status=200)'),
            ("worker/ad-delivery.ts", 'function reply(body:unknown,status=200)'),
        ):
            source = (ROOT / relative).read_text(encoding="utf-8")
            start = source.index(helper)
            self.assertIn('"cache-control":"no-store"', source[start:start + 500])
        federation = (ROOT / "worker/federation.ts").read_text(encoding="utf-8")
        json_start = federation.index("const json = (value: unknown")
        self.assertIn('"cache-control": "no-store"', federation[json_start:json_start + 400])
        self.assertIn('headers.set("cloudflare-cdn-cache-control","no-store")', self.worker)
        self.assertIn('headers.set("x-blueski-worker-execution-id",crypto.randomUUID())', self.worker)

    def test_dynamic_and_delegated_get_head_routes_are_classified_and_no_store(self):
        worker = WORKER.read_text(encoding="utf-8")
        inventory = INVENTORY.read_text(encoding="utf-8")
        dynamic_routes = {
            "/api/stories/{id}": r'if(p.match(/^\/api\/stories\/[A-Za-z0-9_-]{1,128}$/)&&r.method==="GET")',
            "/api/stories/{id}/viewers": r'if(p.match(/^\/api\/stories\/[A-Za-z0-9_-]{1,128}\/viewers$/)&&r.method==="GET")',
            "/media/{assetId}": 'if(p.startsWith("/media/")&&(r.method==="GET"||r.method==="HEAD"))',
            "/media/proxy?url=...": 'if(p==="/media/proxy"&&(r.method==="GET"||r.method==="HEAD"))',
        }
        for route, marker in dynamic_routes.items():
            self.assertIn(marker, worker, f"dynamic/delegated route missing from source: {route}")
            row = next((line for line in inventory.splitlines() if route in line), "")
            self.assertTrue(row, f"dynamic/delegated route missing from cache inventory: {route}")
            self.assertIn("no-store", row.lower(), f"dynamic/delegated route must remain no-store: {route}")

        story_start = worker.index(dynamic_routes["/api/stories/{id}"])
        viewers_start = worker.index(dynamic_routes["/api/stories/{id}/viewers"])
        self.assertLess(story_start, viewers_start)
        self.assertIn("return json(", worker[story_start:viewers_start])

        viewers_end = worker.index('if(p.startsWith("/api/stories/")&&r.method==="DELETE")', viewers_start)
        self.assertIn("return json(", worker[viewers_start:viewers_end])

        proxy_start = worker.index("async function proxyBloggerVideo")
        proxy_end = worker.index("\nasync function run(", proxy_start)
        proxy = worker[proxy_start:proxy_end]
        self.assertIn('"cache-control":"no-store"', proxy)
        self.assertIn('"cloudflare-cdn-cache-control":"no-store"', proxy)
        self.assertIn('"cdn-cache-control":"no-store"', proxy)
        self.assertIn("proxyBloggerVideo(r,target)", worker)

        json_start = worker.index("const json=(x:unknown")
        json_end = worker.index(";", json_start)
        json_helper = worker[json_start:json_end]
        self.assertIn('"cache-control":"no-store"', json_helper)
        self.assertIn('"cloudflare-cdn-cache-control":"no-store"', json_helper)
        self.assertIn('"cdn-cache-control":"no-store"', json_helper)

    def test_recovered_blogger_publications_commit_feed_generation_with_the_post(self):
        start = self.worker.index('if(attempt?.status==="unknown")')
        end = self.worker.index('if(attempt?.status==="processing"&&!ownsReservation)', start)
        recovered = self.worker[start:end]
        self.assertEqual(recovered.count("INSERT INTO blogger_public_feed_revision"), 2)
        self.assertEqual(recovered.count("admitBloggerPublicationEvent(e,recoveredStatements"), 2)
        self.assertNotIn("bumpPublicFeedGeneration(e.DB)", recovered)

    def test_blogger_backfills_advance_generation_atomically_with_content(self):
        posts_start = self.worker.index("function schedulePublicPostsBackfill")
        videos_start = self.worker.index("function schedulePublicVideoIndexRepair", posts_start)
        posts = self.worker[posts_start:videos_start]
        self.assertIn("backfillRows.push(", posts)
        self.assertIn("await e.DB.batch([insert,e.DB.prepare(", posts)
        self.assertIn("WHERE id=1 AND changes()>0", posts)
        self.assertNotIn("INSERT OR IGNORE INTO blogger_public_posts", posts.split("if(backfillRows.length)")[0])

        video_end = self.worker.index("type CachedPollCounts", videos_start)
        videos = self.worker[videos_start:video_end]
        self.assertIn("videoBackfillRows.push(", videos)
        self.assertIn("await e.DB.batch([insert,e.DB.prepare(", videos)
        self.assertIn("staleUpdates.push(", videos)
        self.assertIn("await e.DB.batch([...staleUpdates,generation])", videos)
        self.assertIn("WHERE post_key IN (\"+marks+\") AND has_video=1", videos)

    def test_public_topic_cache_is_generation_keyed_and_external_no_store(self):
        start = self.worker.index('if(p==="/api/public/topics"&&r.method==="GET"){')
        end = self.worker.index('if(p==="/api/public/blogger-video"&&r.method==="GET"){', start)
        route = self.worker[start:end]
        self.assertLess(
            route.index('SELECT revision FROM blogger_public_feed_revision'),
            route.index("caches.default.match(topicCacheKey)"),
            "current durable generation must be read before any topic cache lookup",
        )
        self.assertIn('cacheUrl.searchParams.set("generation",String(generation))', route)
        self.assertNotIn("/__testagram_cache/public-topics/v2", route)
        self.assertIn("if(generation!==null)", route)
        self.assertIn("return noStorePublicResponse(cachedTopics)", route)
        self.assertIn("return noStorePublicResponse(cacheable)", route)
        self.assertIn("if(topicCacheKey)await caches.default.put(topicCacheKey,cacheable.clone())", route)
        helper_start = self.worker.index("function noStorePublicResponse")
        helper_end = self.worker.index("async function refreshPublicFeed", helper_start)
        helper = self.worker[helper_start:helper_end]
        self.assertIn('headers.set("cache-control","no-store")', helper)
        self.assertIn('headers.set("cloudflare-cdn-cache-control","no-store")', helper)

    def test_federation_discovery_revalidates_privacy_before_internal_cache(self):
        federation = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        helper_start = federation.index("function noStoreDiscoveryResponse")
        helper_end = federation.index("export function filterWebFingerLinks", helper_start)
        helpers = federation[helper_start:helper_end]
        self.assertIn('headers.set("cache-control", "no-store")', helpers)
        self.assertIn('headers.set("cloudflare-cdn-cache-control", "no-store")', helpers)
        self.assertIn("return cached ? noStoreDiscoveryResponse(cached) : null", helpers)
        self.assertIn("if (cached) return noStoreDiscoveryResponse(cached)", helpers)
        self.assertIn("await cache.put(key, cacheable.clone())", helpers)
        self.assertIn("return noStoreDiscoveryResponse(cacheable)", helpers)

        webfinger_start = federation.index('if (path === "/.well-known/webfinger" && request.method === "GET")')
        actor_start = federation.index('const actorMatch = /^\\/ap\\/actors\\/', webfinger_start)
        webfinger = federation[webfinger_start:actor_start]
        self.assertLess(webfinger.index("const profile = await localProfile"), webfinger.index("readPublicDiscoveryCache"))
        self.assertIn("if (!profile || !profile.enabled || profile.is_private)", webfinger)

        actor_end = federation.index('if ((path === "/inbox"', actor_start)
        actor = federation[actor_start:actor_end]
        self.assertLess(actor.index("const profile = await localProfileById"), actor.index("readPublicDiscoveryCache"))
        self.assertLess(actor.index("if (revoking && collection)"), actor.index("readPublicDiscoveryCache"))
        self.assertIn("if (!collection && !revoking)", actor)
        self.assertIn("noStoreDiscoveryResponse", helpers)

    def test_mutable_public_blogger_feed_is_externally_no_store_on_every_cache_path(self):
        start = self.worker.index('if(p==="/api/public/feed"&&r.method==="GET"){')
        end = self.worker.index('if(p==="/api/blogs/refresh"', start)
        route = self.worker[start:end]
        for directive in (
            'headers.set("cache-control","no-store")',
            'headers.set("cloudflare-cdn-cache-control","no-store")',
            'headers.set("pragma","no-cache")',
        ):
            with self.subTest(directive=directive):
                self.assertGreaterEqual(
                    route.count(directive), 3,
                    "fresh HIT, stale HIT and MISS must all override internal cache headers",
                )
        self.assertNotRegex(route, r'headers\.set\("cache-control","public')
        self.assertIn("cache.put(freshKey,fresh.clone())", self.worker)
        self.assertIn("cache.put(staleKey,stale)", self.worker)

if __name__ == "__main__":
    unittest.main()
