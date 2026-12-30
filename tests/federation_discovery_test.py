import re
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class FederationDiscoveryQueryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        match = re.search(
            r"env\.DB\.prepare\(`(WITH candidates AS \(.*?LIMIT \? OFFSET \?)`\)\.bind\(user\.id,user\.id,user\.id,user\.id,limit\+1,offset\)\.all<any>\(\)",
            source,
            re.DOTALL,
        )
        if not match:
            raise AssertionError("Could not extract the exact federation discovery SQL from worker/federation.ts")
        cls.query_sql_text = match.group(1)

    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE federation_objects (
                object_id TEXT, canonical_url TEXT, content_text TEXT, published_at TEXT,
                actor_url TEXT, deleted INTEGER, visibility TEXT, in_reply_to TEXT,
                attachments_json TEXT DEFAULT '[]'
            );
            CREATE TABLE federation_remote_actors (
                actor_url TEXT, display_name TEXT, preferred_username TEXT, domain TEXT, disabled INTEGER,
                avatar_url TEXT
            );
            CREATE TABLE federation_follows (
                local_user_id TEXT, remote_actor_url TEXT, direction TEXT, status TEXT
            );
            CREATE TABLE federation_moderation (object_id TEXT, action TEXT);
            CREATE TABLE federation_remote_blocks (local_user_id TEXT, actor_url TEXT);
            CREATE TABLE federation_remote_likes (object_id TEXT, actor_url TEXT, activity_id TEXT);
            CREATE TABLE federation_remote_announces (activity_id TEXT, actor_url TEXT, object_id TEXT);
            CREATE TABLE federation_local_interactions (local_user_id TEXT, object_id TEXT, interaction_type TEXT, activity_id TEXT, activity_json TEXT);
            CREATE TABLE federation_local_replies (id TEXT, object_id TEXT, user_id TEXT, post_key TEXT, activity_json TEXT);
        """)
        self.now = datetime.now(timezone.utc)

    def tearDown(self):
        self.db.close()

    def add_actor(self, actor_id, domain, *, followed_by="someone", personalized=False, disabled=0):
        actor_url = f"https://{domain}/users/{actor_id}"
        self.db.execute(
            "INSERT INTO federation_remote_actors(actor_url,display_name,preferred_username,domain,disabled,avatar_url) VALUES (?,?,?,?,?,?)",
            (actor_url, actor_id.title(), actor_id, domain, disabled, f"https://{domain}/avatar.png"),
        )
        if followed_by:
            self.db.execute(
                "INSERT INTO federation_follows VALUES (?,?,?,?)",
                (followed_by, actor_url, "outbound", "accepted"),
            )
        if personalized:
            self.db.execute(
                "INSERT INTO federation_follows VALUES (?,?,?,?)",
                ("member-1", actor_url, "outbound", "accepted"),
            )
        return actor_url

    def add_post(self, object_id, actor_url, *, domain_url=None, published=None,
                 visibility="public", deleted=0, in_reply_to=None, text=None):
        published = published or self.now.isoformat()
        canonical = domain_url if domain_url is not None else f"https://posts.example/{object_id}"
        text = text or f"Useful public post {object_id} with enough content for discovery #Testagram"
        self.db.execute(
            "INSERT INTO federation_objects(object_id,canonical_url,content_text,published_at,actor_url,deleted,visibility,in_reply_to,attachments_json) VALUES (?,?,?,?,?,?,?,?,?)",
            (object_id, canonical, text, published, actor_url, deleted, visibility, in_reply_to, "[]"),
        )

    def run_query(self, limit=100, offset=0):
        rows = self.db.execute(self.query_sql_text, ("member-1", "member-1", "member-1", "member-1", limit + 1, offset)).fetchall()
        return rows[:limit]

    def test_only_public_recent_root_posts_from_trusted_enabled_actors_are_returned(self):
        good = self.add_actor("good", "good.example", personalized=True)
        untrusted = self.add_actor("untrusted", "untrusted.example", followed_by=None)
        private = self.add_actor("private", "private.example")
        hidden = self.add_actor("hidden", "hidden.example")
        blocked = self.add_actor("blocked", "blocked.example")
        reply = self.add_actor("reply", "reply.example")
        deleted = self.add_actor("deleted", "deleted.example")
        stale = self.add_actor("stale", "stale.example")
        disabled = self.add_actor("disabled", "disabled.example", disabled=1)

        self.add_post("good-post", good)
        self.add_post("untrusted-post", untrusted)
        self.add_post("private-post", private, visibility="followers")
        self.add_post("hidden-post", hidden)
        self.db.execute("INSERT INTO federation_moderation VALUES (?,?)", ("hidden-post", "hidden"))
        self.add_post("blocked-post", blocked)
        self.db.execute("INSERT INTO federation_remote_blocks VALUES (?,?)", ("member-1", blocked))
        self.add_post("reply-post", reply, in_reply_to="https://reply.example/parent")
        self.add_post("deleted-post", deleted, deleted=1)
        self.add_post("stale-post", stale, published=(self.now - timedelta(days=31)).isoformat())
        self.add_post("disabled-post", disabled)

        rows = self.run_query()
        ids = {row["id"] for row in rows}
        self.assertIn("good-post", ids)
        self.assertNotIn("untrusted-post", ids)
        self.assertNotIn("private-post", ids)
        self.assertNotIn("hidden-post", ids)
        self.assertNotIn("blocked-post", ids)
        self.assertNotIn("reply-post", ids)
        self.assertNotIn("deleted-post", ids)
        self.assertNotIn("stale-post", ids)
        self.assertNotIn("disabled-post", ids)
        good_row = next(row for row in rows if row["id"] == "good-post")
        self.assertEqual(good_row["personalized"], 1)

    def test_discovery_returns_real_remote_and_local_engagement_counts_and_viewer_state(self):
        actor = self.add_actor("counts", "counts.example", personalized=True)
        self.add_post("counts-post", actor, domain_url="https://counts.example/posts/1")
        self.db.executemany(
            "INSERT INTO federation_remote_likes VALUES (?,?,?)",
            [("counts-post", actor, "like-1"), ("counts-post", actor, "like-2")],
        )
        self.db.executemany(
            "INSERT INTO federation_remote_announces VALUES (?,?,?)",
            [("announce-1", actor, "counts-post"), ("announce-duplicate", actor, "counts-post")],
        )
        self.db.executemany(
            "INSERT INTO federation_local_interactions VALUES (?,?,?,?,?)",
            [
                ("member-1", "counts-post", "Like", "local-like", "{}"),
                ("member-1", "counts-post", "Announce", "local-announce", "{}"),
            ],
        )
        self.add_post("counts-reply", actor, domain_url="https://counts.example/posts/reply",
                      in_reply_to="https://counts.example/posts/1")
        self.db.execute("INSERT INTO federation_local_replies VALUES (?,?,?,?,?)", ("local-reply", "https://blueski.top/ap/objects/local-reply", "member-1", "https://counts.example/posts/1", "{}"))
        row = next(row for row in self.run_query() if row["id"] == "counts-post")
        self.assertEqual(row["likes"], 3)
        self.assertEqual(row["replies"], 2)
        self.assertEqual(row["reposts"], 2)
        self.assertIn("COUNT(DISTINCT announce.actor_url)", self.query_sql_text)
        self.assertEqual(row["liked"], 1)
        self.assertEqual(row["boosted"], 1)
        self.assertEqual(row["avatar_url"], "https://counts.example/avatar.png")
        self.assertEqual(row["attachments_json"], "[]")

    def test_actor_domain_and_canonical_url_caps_are_enforced(self):
        actor = self.add_actor("busy", "busy.example")
        for index in range(6):
            self.add_post(
                f"busy-{index}", actor,
                published=(self.now - timedelta(minutes=index)).isoformat(),
            )

        duplicate_actor = self.add_actor("duplicate", "duplicate.example")
        self.add_post("duplicate-old", duplicate_actor, domain_url="https://same.example/post/1",
                      published=(self.now - timedelta(minutes=10)).isoformat())
        self.add_post("duplicate-new", duplicate_actor, domain_url="https://same.example/post/1",
                      published=(self.now - timedelta(minutes=1)).isoformat())

        for index in range(21):
            domain_actor = self.add_actor(f"domain-{index}", "crowded.example")
            self.add_post(
                f"domain-post-{index}", domain_actor,
                published=(self.now - timedelta(seconds=index)).isoformat(),
            )

        rows = self.run_query()
        busy_rows = [row for row in rows if row["actor_url"] == actor]
        crowded_rows = [row for row in rows if row["domain"] == "crowded.example"]
        duplicate_rows = [row for row in rows if row["url"] == "https://same.example/post/1"]

        self.assertEqual(len(busy_rows), 4)
        self.assertEqual(len(crowded_rows), 20)
        self.assertEqual(len(duplicate_rows), 1)
        self.assertEqual(duplicate_rows[0]["id"], "duplicate-new")

    def test_webfinger_profile_lookup_joins_the_optional_profile_avatar_table(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        lookup = re.search(r"async function localProfile\(.*?\n}\n", source, re.DOTALL)
        self.assertIsNotNone(lookup, "WebFinger local profile lookup must exist")
        sql = lookup.group(0)
        self.assertIn("COALESCE(pb.avatar_url,u.avatar_url)", sql)
        self.assertIn("LEFT JOIN member_profile_branding pb ON pb.user_id=u.id", sql,
                      "WebFinger must join the profile branding alias it selects")

    def test_requested_result_limit_is_applied(self):
        actor = self.add_actor("many", "many.example")
        for index in range(5):
            self.add_post(
                f"limited-{index}", actor,
                published=(self.now - timedelta(minutes=index)).isoformat(),
            )
        self.assertEqual(len(self.run_query(limit=2)), 2)

    def test_offset_pages_are_disjoint_and_preserve_order(self):
        actor = self.add_actor("paged", "paged.example")
        for index in range(5):
            self.add_post(
                f"paged-{index}", actor,
                published=(self.now - timedelta(minutes=index)).isoformat(),
            )
        first = self.run_query(limit=2, offset=0)
        second = self.run_query(limit=2, offset=2)
        self.assertEqual(len(first), 2)
        self.assertEqual(len(second), 2)
        self.assertTrue({row["id"] for row in first}.isdisjoint({row["id"] for row in second}))
        self.assertEqual(first[0]["id"], "paged-0")
        self.assertEqual(second[0]["id"], "paged-2")


class FederationOpenInstanceBoundaryTests(unittest.TestCase):
    def test_directory_endpoint_accepts_public_domains_beyond_seed_candidates(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        self.assertNotIn("CURATED_FEDERATION_INSTANCE_DOMAINS", source)
        self.assertIn("User-directed discovery accepts public domains beyond the seed directory", source)
        handler = source.split('if (path === "/api/federation/instances"', 1)[1].split('if (path === "/api/federation/resolve"', 1)[0]
        self.assertIn("discoverFederationInstance(domain)", handler)
        self.assertIn("isPublicFederationDomain(domain)", source)

    def test_peer_suggestions_are_bounded_and_never_recursively_followed(self):
        source = (ROOT / "src" / "federation.tsx").read_text(encoding="utf-8")
        self.assertIn("discoveredInstance?.peers", source)
        self.assertIn("Select a peer above to check its public metadata", source)
        self.assertIn("Peer discovery is bounded to 15 suggestions per checked instance", source)
        self.assertIn("no account is followed automatically", source)

    def test_peer_discovery_is_bounded_and_does_not_recursively_crawl(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        self.assertIn("rawPeers.slice(0,500)", source)
        self.assertIn(".slice(0,15)", source)
        self.assertNotIn("CURATED_FEDERATION_INSTANCE_DOMAINS", source)

    def test_explicit_actor_resolution_is_not_limited_by_directory_candidates(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        handler = source.split('if (path === "/api/federation/resolve"', 1)[1].split('if (path === "/.well-known/nodeinfo"', 1)[0]
        self.assertIn("resolveActorInput(handle,signer)", handler)
        self.assertNotIn("CURATED_FEDERATION_INSTANCE_DOMAINS", handler)


if __name__ == "__main__":
    unittest.main()


class FederationOpenInstanceDiscoveryBoundaryTests(unittest.TestCase):
    def test_instance_discovery_is_open_but_authenticated_rate_limited_and_public_only(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        handler_start = source.index('if (path === "/api/federation/instances"')
        handler_end = source.index('if (path === "/api/federation/resolve"', handler_start)
        handler = source[handler_start:handler_end]
        self.assertIn("services.current()", handler, "instance discovery must require an authenticated member")
        self.assertIn("rateLimitScoped", handler, "instance discovery must be scoped and rate limited")
        self.assertIn("isPublicFederationDomain(domain)", handler, "only public, safe HTTPS instance domains may be probed")
        self.assertIn("discoverFederationInstance(domain)", handler, "the explicitly selected domain must be checked")
        self.assertNotIn("CURATED_FEDERATION_INSTANCE_DOMAINS", handler,
                         "the curated starter list must not be a server-side discovery allowlist")

    def test_peer_suggestions_are_bounded_and_never_recursively_followed(self):
        source = (ROOT / "src" / "federation.tsx").read_text(encoding="utf-8")
        self.assertIn("discoveredInstance?.peers", source)
        self.assertIn("Select a peer above to check its public metadata", source)
        self.assertIn("Peer discovery is bounded to 15 suggestions per checked instance", source)
        self.assertIn("no account is followed automatically", source)

    def test_explicit_actor_resolution_is_not_limited_by_the_directory_shortlist(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        handler = source.split('if (path === "/api/federation/resolve"', 1)[1].split('if (path === "/.well-known/nodeinfo"', 1)[0]
        self.assertIn("resolveActorInput(handle,signer)", handler)
        self.assertNotIn("CURATED_FEDERATION_INSTANCE_DOMAINS", handler)


if __name__ == "__main__":
    unittest.main()
