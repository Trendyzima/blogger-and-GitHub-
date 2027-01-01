import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker" / "migrations" / "20261231_public_feed_generation.sql"
WORKER = ROOT / "worker" / "index.ts"
PREVIOUS_MIGRATION = ROOT / "worker" / "migrations" / "20261231_blogger_websub_subscriptions.sql"


class PublicFeedGenerationMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE connected_blogs(blog_id TEXT PRIMARY KEY, user_id TEXT, role TEXT, name TEXT, url TEXT);
            CREATE TABLE member_profile_controls(user_id TEXT PRIMARY KEY, is_private INTEGER);
            CREATE TABLE users(id TEXT PRIMARY KEY, display_name TEXT, avatar_url TEXT);
            CREATE TABLE member_profile_branding(user_id TEXT PRIMARY KEY, avatar_url TEXT);
            CREATE TABLE testagram_profiles(user_id TEXT PRIMARY KEY, handle TEXT, bio TEXT);
            CREATE TABLE social_profiles(user_id TEXT PRIMARY KEY, blogger_profile_url TEXT);
            CREATE TABLE testagram_native_posts(id TEXT PRIMARY KEY, post_key TEXT UNIQUE, owner_id TEXT, title TEXT, content_html TEXT, labels_json TEXT, published_at TEXT, updated_at TEXT, status TEXT, idempotency_key TEXT, payload_hash TEXT, UNIQUE(owner_id,idempotency_key));
            CREATE TABLE youtube_public_videos(video_id TEXT PRIMARY KEY,owner_id TEXT,channel_id TEXT,canonical_url TEXT,title TEXT,description TEXT,channel_title TEXT,published_at TEXT,thumbnail_url TEXT,privacy_status TEXT,embeddable INTEGER,made_for_kids INTEGER,is_testagram_upload INTEGER,excluded_at TEXT,metadata_refreshed_at TEXT);
        """)
        # The WebSub migration already creates the singleton revision row.
        # Generation triggers must safely extend that existing schema.
        self.db.executescript(PREVIOUS_MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def revision(self):
        return self.db.execute(
            "SELECT revision FROM blogger_public_feed_revision WHERE id=1"
        ).fetchone()[0]

    def test_blog_connection_role_and_disconnect_advance_generation(self):
        start = self.revision()
        self.db.execute("INSERT INTO connected_blogs VALUES('b1','u1','ADMIN','Blog','https://example.test')")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("UPDATE connected_blogs SET role='READER',url='https://example.test/updated' WHERE blog_id='b1'")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("UPDATE connected_blogs SET role='READER' WHERE blog_id='b1'")
        self.assertEqual(self.revision(), start + 2, "no-op ownership update must not churn generation")
        self.db.execute("DELETE FROM connected_blogs WHERE blog_id='b1'")
        self.assertEqual(self.revision(), start + 3)

    def test_privacy_revocation_advances_generation_transactionally(self):
        start = self.revision()
        self.db.execute("INSERT INTO member_profile_controls VALUES('u1',0)")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("UPDATE member_profile_controls SET is_private=1 WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("UPDATE member_profile_controls SET is_private=1 WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 2, "no-op privacy update must not churn generation")
        self.db.execute("DELETE FROM member_profile_controls WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 3)

    def test_native_moderation_and_delete_advance_generation(self):
        start = self.revision()
        self.db.execute(
            "INSERT INTO testagram_native_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            ("n1", "https://blueski.top/#/post?key=n1", "u1", "title", "body", "[]",
             "2026-12-31T00:00:00Z", "2026-12-31T00:00:00Z", "published", "idem-native-test-0001", "hash-n1"),
        )
        self.assertEqual(self.revision(), start + 1, "published insert trigger must advance generation atomically")
        self.db.execute("UPDATE testagram_native_posts SET status='deleted' WHERE post_key='https://blueski.top/#/post?key=n1'")
        self.assertEqual(self.revision(), start + 2, "public-to-deleted transition must advance generation")
        self.db.execute("DELETE FROM testagram_native_posts WHERE post_key='https://blueski.top/#/post?key=n1'")
        self.assertEqual(self.revision(), start + 2, "deleting an already-revoked post must not churn generation")
        self.db.execute(
            "INSERT INTO testagram_native_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            ("n2", "https://blueski.top/#/post?key=n2", "u1", "title", "body", "[]",
             "2026-12-31T00:00:00Z", "2026-12-31T00:00:00Z", "published", "idem-native-test-0002", "hash-n2"),
        )
        self.db.execute("DELETE FROM testagram_native_posts WHERE id='n2'")
        self.assertEqual(self.revision(), start + 4, "published deletion must advance generation atomically")

    def test_author_presentation_updates_advance_generation(self):
        start = self.revision()
        self.db.execute("INSERT INTO users VALUES('u1','Before',NULL)")
        self.assertEqual(self.revision(), start)
        self.db.execute("UPDATE users SET display_name='After' WHERE id='u1'")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("INSERT INTO member_profile_branding VALUES('u1','avatar-a')")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("UPDATE member_profile_branding SET avatar_url='avatar-b' WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 3)
        self.db.execute("DELETE FROM member_profile_branding WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 4)

    def test_handle_bio_and_blogger_profile_url_changes_advance_generation(self):
        start = self.revision()
        self.db.execute("INSERT INTO testagram_profiles VALUES('u1','before','bio')")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("INSERT INTO social_profiles VALUES('u1','https://example.com/old')")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("UPDATE testagram_profiles SET handle='after' WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 3)
        self.db.execute("UPDATE testagram_profiles SET bio='new bio' WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 4)
        self.db.execute("UPDATE social_profiles SET blogger_profile_url='https://example.com/new' WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 5)
        self.db.execute("DELETE FROM testagram_profiles WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 6)
        self.db.execute("DELETE FROM social_profiles WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 7)

    def test_native_post_insert_update_delete_advance_generation_atomically(self):
        start = self.revision()
        values = ("n1", "https://blueski.top/#/post?key=n1", "u1", "Title", "Body", "[]",
                  "2026-12-31T00:00:00Z", "2026-12-31T00:00:00Z", "published", "idem-00000000000001", "hash1")
        self.db.execute("INSERT INTO testagram_native_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)", values)
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("INSERT OR IGNORE INTO testagram_native_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                        ("n2", "https://blueski.top/#/post?key=n2", "u1", "Title", "Body", "[]",
                         "2026-12-31T00:00:00Z", "2026-12-31T00:00:00Z", "published", "idem-00000000000001", "hash1"))
        self.assertEqual(self.revision(), start + 1, "idempotent replay must not churn generation")
        self.db.execute("UPDATE testagram_native_posts SET title='Edited' WHERE id='n1'")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("UPDATE testagram_native_posts SET title='Edited' WHERE id='n1'")
        self.assertEqual(self.revision(), start + 2, "no-op native update must not churn generation")
        self.db.execute("UPDATE testagram_native_posts SET status='deleted' WHERE id='n1'")
        self.assertEqual(self.revision(), start + 3)
        self.db.execute("DELETE FROM testagram_native_posts WHERE id='n1'")
        self.assertEqual(self.revision(), start + 3, "deleting an already-revoked post must not churn generation")

    def test_native_published_delete_advances_generation(self):
        start = self.revision()
        self.db.execute(
            "INSERT INTO testagram_native_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            ("n-delete", "https://blueski.top/#/post?key=n-delete", "u1", "Title", "Body", "[]",
             "2026-12-31T00:00:00Z", "2026-12-31T00:00:00Z", "published", "idem-delete-0000001", "hash-delete"),
        )
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("DELETE FROM testagram_native_posts WHERE id='n-delete'")
        self.assertEqual(self.revision(), start + 2)

    def test_native_post_and_generation_roll_back_together_when_revision_write_fails(self):
        self.db.execute("""
            CREATE TRIGGER reject_generation_update
            BEFORE UPDATE ON blogger_public_feed_revision
            BEGIN
                SELECT RAISE(ABORT, 'simulated D1 write quota exhaustion');
            END
        """)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO testagram_native_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                ("n-fail", "https://blueski.top/#/post?key=n-fail", "u1", "Title", "Body", "[]",
                 "2026-12-31T00:00:00Z", "2026-12-31T00:00:00Z", "published", "idem-fail-00000001", "hash-fail"),
            )
        self.assertIsNone(self.db.execute(
            "SELECT id FROM testagram_native_posts WHERE id='n-fail'"
        ).fetchone(), "post insertion must roll back when generation advancement fails")

    def test_concurrent_native_mutations_preserve_monotonic_generation(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = Path(directory) / "generation-concurrency.sqlite3"
            disk = sqlite3.connect(database_path)
            self.db.backup(disk)
            disk.close()
            start = self.revision()

            def publish(index):
                connection = sqlite3.connect(database_path, timeout=15)
                try:
                    connection.execute("PRAGMA busy_timeout=15000")
                    connection.execute("BEGIN IMMEDIATE")
                    connection.execute(
                        "INSERT INTO testagram_native_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                        (f"n-{index}", f"https://blueski.top/#/post?key=n-{index}", "u1",
                         f"Title {index}", "Body", "[]", "2026-12-31T00:00:00Z",
                         "2026-12-31T00:00:00Z", "published", f"idem-{index:016d}", f"hash-{index}"),
                    )
                    connection.commit()
                finally:
                    connection.close()

            with ThreadPoolExecutor(max_workers=8) as executor:
                list(executor.map(publish, range(16)))

            check = sqlite3.connect(database_path)
            try:
                revision = check.execute(
                    "SELECT revision FROM blogger_public_feed_revision WHERE id=1"
                ).fetchone()[0]
                count = check.execute(
                    "SELECT COUNT(*) FROM testagram_native_posts WHERE status='published'"
                ).fetchone()[0]
            finally:
                check.close()
            self.assertEqual(count, 16)
            self.assertEqual(revision, start + 16, "concurrent writes must not lose generation increments")

    def test_blogger_ingestion_content_and_generation_share_each_d1_batch(self):
        worker = WORKER.read_text(encoding="utf-8")
        post_statement = worker.index("const postStatement=e.DB.prepare")
        generation_statement = worker.index(
            'const generationStatement=e.DB.prepare("UPDATE blogger_public_feed_revision SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=1 AND changes()>0")',
            post_statement,
        )
        seen_statement = worker.index("const seenStatement=e.DB.prepare", generation_statement)
        batch = worker.index("e.DB.batch([...owners,postStatement,generationStatement,seenStatement])", seen_statement)
        self.assertLess(post_statement, generation_statement)
        self.assertLess(generation_statement, seen_statement)
        self.assertLess(seen_statement, batch)
        self.assertIn(
            "batchResults.slice(owners.length,owners.length+1).some(result=>Number(result.meta?.changes||0)>0)",
            worker,
        )
        self.assertIn("const removalResults=await e.DB.batch([", worker)
        self.assertNotIn("Blogger public feed revision update deferred", worker)

    def test_blogger_publication_generation_is_in_the_publication_batch(self):
        worker = WORKER.read_text(encoding="utf-8")
        generation = worker.index('if(!b.draft)statements.push(e.DB.prepare("INSERT INTO blogger_public_feed_revision')
        publication = worker.index("admitBloggerPublicationEvent(e,statements")
        self.assertLess(generation, publication)
        self.assertNotIn("Public feed generation update deferred", worker)

    def test_native_post_generation_is_triggered_not_best_effort(self):
        worker = WORKER.read_text(encoding="utf-8")
        migration = MIGRATION.read_text(encoding="utf-8")
        for trigger in (
            "trg_public_feed_gen_native_insert",
            "trg_public_feed_gen_native_update",
            "trg_public_feed_gen_native_delete",
        ):
            self.assertIn(trigger, migration)
        self.assertNotIn("Native post generation update deferred", worker)

    def test_vps_candidate_post_write_and_generation_share_one_d1_batch(self):
        worker = WORKER.read_text(encoding="utf-8")
        self.assertIn("const write=e.DB.prepare(`INSERT INTO blogger_public_posts(", worker)
        self.assertIn("const writeOutcomes=results.filter", worker)
        self.assertIn("...writeOutcomes.map(result=>result.write)", worker)
        self.assertIn('e.DB.prepare("UPDATE blogger_public_feed_revision SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=1")', worker)
        self.assertNotIn("Queued Blogger feed generation update deferred", worker)

    def test_youtube_public_representation_changes_advance_generation(self):
        start = self.revision()
        values = ("v1", "u1", "channel1", "https://youtube.com/watch?v=v1", "Title", "Description",
                  "Channel", "2026-12-31T00:00:00Z", "https://img.example/v1.jpg", "public", 1, 0, 0, None,
                  "2026-12-31T00:00:00Z")
        self.db.execute("INSERT INTO youtube_public_videos VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", values)
        self.assertEqual(self.revision(), start, "bulk insert generation is advanced by the Main batch")
        self.db.execute("UPDATE youtube_public_videos SET metadata_refreshed_at='2027-01-01T00:00:00Z' WHERE video_id='v1'")
        self.assertEqual(self.revision(), start, "metadata-only refresh must not churn generation")
        self.db.execute("UPDATE youtube_public_videos SET excluded_at=CURRENT_TIMESTAMP WHERE video_id='v1'")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("DELETE FROM youtube_public_videos WHERE video_id='v1'")
        self.assertEqual(self.revision(), start + 1, "bulk delete generation is advanced by the Main batch")

    def test_public_feed_cache_is_keyed_by_current_durable_generation(self):
        worker = WORKER.read_text(encoding="utf-8")
        route_start = worker.index('if(p==="/api/public/posts"&&r.method==="GET"){')
        route_end = worker.index('if(p==="/api/public/feed"&&r.method==="GET"){', route_start)
        route = worker[route_start:route_end]
        generation_read = route.index("SELECT revision FROM blogger_public_feed_revision WHERE id=1")
        cache_lookup = route.index("caches.default.match(generationCacheKey)")
        self.assertLess(generation_read, cache_lookup, "the durable generation must be checked before any shared cache hit")
        self.assertIn("/__testagram_cache/public-posts/generation-v1", route)
        self.assertIn('cacheUrl.searchParams.set("generation",String(generation))', route)
        self.assertIn('cacheUrl.searchParams.set("maxResults",String(maxResults))', route)
        self.assertIn('cacheUrl.searchParams.set("startIndex",String(startIndex))', route)
        self.assertIn('cacheUrl.searchParams.set("youtube"', route)
        self.assertIn('"x-testagram-cache":"GENERATION_HIT"', route)
        self.assertIn("caches.default.put(generationCacheKey", route)

    def test_mutable_unified_feed_remains_no_store_on_every_cache_path(self):
        worker = WORKER.read_text(encoding="utf-8")
        route_start = worker.index('if(p==="/api/public/posts"&&r.method==="GET"){')
        route_end = worker.index('if(p==="/api/public/feed"&&r.method==="GET"){', route_start)
        route = worker[route_start:route_end]
        self.assertIn('"cache-control":"no-store"', route)
        self.assertIn('"cloudflare-cdn-cache-control":"no-store"', route)
        self.assertIn('"pragma":"no-cache"', route)
        self.assertIn('"cache-control":"public, max-age=60"', route, "only the internal Worker Cache API representation may be cached")

    def test_public_feed_cache_key_contains_no_viewer_or_secret_material(self):
        worker = WORKER.read_text(encoding="utf-8")
        route_start = worker.index('if(p==="/api/public/posts"&&r.method==="GET"){')
        route_end = worker.index('if(p==="/api/public/feed"&&r.method==="GET"){', route_start)
        route = worker[route_start:route_end]
        key_start = route.index('const cacheUrl=new URL(')
        key_end = route.index("generationCacheKey=new Request", key_start)
        key = route[key_start:key_end].lower()
        for forbidden in ("authorization", "cookie", "session", "user_id", "owner_id", "token"):
            self.assertNotIn(forbidden, key)

    def test_generation_read_failure_never_serves_an_unvalidated_cached_snapshot(self):
        worker = WORKER.read_text(encoding="utf-8")
        route_start = worker.index('if(p==="/api/public/posts"&&r.method==="GET"){')
        route_end = worker.index('if(p==="/api/public/feed"&&r.method==="GET"){', route_start)
        route = worker[route_start:route_end]
        self.assertIn('if(classifyD1QuotaFailure(error)==="rows_read")return readQuotaUnavailable()', route)
        self.assertNotIn("getPublicFeedSnapshot", route)
        self.assertNotIn("VPS_PUBLIC_SNAPSHOT", route)

    def test_generation_migration_is_idempotent_after_existing_websub_schema(self):
        before = self.revision()
        self.assertGreaterEqual(before, 1, "the pre-existing WebSub revision row must be upgraded to a valid generation")
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.assertEqual(self.revision(), before)
        names = {
            row[0]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_public_feed_gen_%'"
            )
        }
        self.assertGreaterEqual(len(names), 20)
        self.assertIn("trg_public_feed_gen_youtube_visibility_update", names)
        self.assertTrue({"trg_public_feed_gen_native_insert", "trg_public_feed_gen_native_update", "trg_public_feed_gen_native_delete", "trg_public_feed_gen_youtube_visibility_update"}.issubset(names))


    def test_blogger_content_batch_rolls_back_when_generation_advance_fails(self):
        self.db.execute("""
            CREATE TABLE blogger_public_posts(
                post_key TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                blog_id TEXT NOT NULL,
                title TEXT NOT NULL,
                content_html TEXT NOT NULL
            )
        """)
        self.db.execute("""
            CREATE TRIGGER reject_generation_update
            BEFORE UPDATE ON blogger_public_feed_revision
            BEGIN
                SELECT RAISE(ABORT, 'simulated D1 write quota exhaustion');
            END
        """)
        start = self.revision()
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute(
                    "INSERT INTO blogger_public_posts VALUES(?,?,?,?,?)",
                    ("https://member.example/post/1", "member-1", "blog-1", "Post", "Body"),
                )
                self.db.execute(
                    "UPDATE blogger_public_feed_revision SET revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1"
                )
        self.assertIsNone(
            self.db.execute(
                "SELECT post_key FROM blogger_public_posts WHERE post_key=?",
                ("https://member.example/post/1",),
            ).fetchone(),
            "the content write must roll back with its failed generation update",
        )
        self.assertEqual(self.revision(), start)

    def test_privacy_revocation_rolls_back_when_generation_advance_fails(self):
        self.db.execute("INSERT INTO member_profile_controls VALUES('u-private',0)")
        self.db.commit()
        start = self.revision()
        self.db.execute("""
            CREATE TRIGGER reject_generation_update
            BEFORE UPDATE ON blogger_public_feed_revision
            BEGIN
                SELECT RAISE(ABORT, 'simulated D1 write quota exhaustion');
            END
        """)
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute(
                    "UPDATE member_profile_controls SET is_private=1 WHERE user_id='u-private'"
                )
        privacy = self.db.execute(
            "SELECT is_private FROM member_profile_controls WHERE user_id='u-private'"
        ).fetchone()[0]
        self.assertEqual(privacy, 0, "privacy state and generation must commit or roll back together")
        self.assertEqual(self.revision(), start)

    def test_blogger_ownership_revocation_rolls_back_when_generation_advance_fails(self):
        self.db.execute(
            "INSERT INTO connected_blogs VALUES('blog-1','u1','ADMIN','Member blog','https://example.test')"
        )
        self.db.commit()
        start = self.revision()
        self.db.execute("""
            CREATE TRIGGER reject_generation_update
            BEFORE UPDATE ON blogger_public_feed_revision
            BEGIN
                SELECT RAISE(ABORT, 'simulated D1 write quota exhaustion');
            END
        """)
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute(
                    "UPDATE connected_blogs SET role='REVOKED' WHERE blog_id='blog-1' AND user_id='u1'"
                )
        role = self.db.execute(
            "SELECT role FROM connected_blogs WHERE blog_id='blog-1' AND user_id='u1'"
        ).fetchone()[0]
        self.assertEqual(role, "ADMIN", "ownership revocation and generation must commit or roll back together")
        self.assertEqual(self.revision(), start)


if __name__ == "__main__":
    unittest.main()
