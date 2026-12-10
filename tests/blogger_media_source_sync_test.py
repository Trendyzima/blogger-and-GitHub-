import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker/migrations/20261210_blogger_media_source_sync.sql"
WORKER = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
DEPLOY = (ROOT / ".github/workflows/deploy-worker.yml").read_text(encoding="utf-8")


class BloggerMediaSourceSyncTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript("""
            CREATE TABLE users(id TEXT PRIMARY KEY);
            CREATE TABLE connected_blogs(blog_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id));
            CREATE TABLE media_assets(
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL REFERENCES users(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id),
                media_url TEXT NOT NULL,
                UNIQUE(owner_id,blog_id,media_url)
            );
        """)
        self.db.execute("INSERT INTO users(id) VALUES('owner-1'),('owner-2')")
        self.db.execute("INSERT INTO connected_blogs(blog_id,user_id) VALUES('blog-1','owner-1'),('blog-2','owner-2')")
        self.db.execute("INSERT INTO media_assets(id,owner_id,blog_id,media_url) VALUES(?,?,?,?)",
                        ("asset-1", "owner-1", "blog-1", "https://blogger.googleusercontent.com/a.jpg"))
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_migration_is_idempotent(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        columns = {row[1] for row in self.db.execute("PRAGMA table_info(blogger_media_sources)")}
        self.assertTrue({"owner_id", "blog_id", "blogger_post_id", "media_asset_id", "source_updated_at", "source_status"} <= columns)

    def test_source_link_upsert_is_idempotent_and_reactivates_same_asset(self):
        sql = """INSERT INTO blogger_media_sources(
            id,owner_id,blog_id,blogger_post_id,media_asset_id,source_updated_at,source_status
        ) VALUES(?,?,?,?,?,?,'active')
        ON CONFLICT(owner_id,blog_id,blogger_post_id,media_asset_id) DO UPDATE SET
            source_updated_at=excluded.source_updated_at,
            source_status='active',
            last_seen_at=CURRENT_TIMESTAMP,
            updated_at=CURRENT_TIMESTAMP"""
        values = ("link-1", "owner-1", "blog-1", "post-1", "asset-1", "2026-12-10T10:00:00Z")
        self.db.execute(sql, values)
        self.db.execute("UPDATE blogger_media_sources SET source_status='removed' WHERE id='link-1'")
        self.db.execute(sql, ("link-2", "owner-1", "blog-1", "post-1", "asset-1", "2026-12-10T11:00:00Z"))
        row = self.db.execute("SELECT id,source_updated_at,source_status FROM blogger_media_sources").fetchone()
        self.assertEqual(row, ("link-1", "2026-12-10T11:00:00Z", "active"))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM blogger_media_sources").fetchone()[0], 1)

    def test_removed_source_relationship_never_deletes_shared_media_asset(self):
        self.db.execute("""INSERT INTO blogger_media_sources(id,owner_id,blog_id,blogger_post_id,media_asset_id)
            VALUES('link-1','owner-1','blog-1','post-1','asset-1')""")
        self.db.execute("UPDATE blogger_media_sources SET source_status='removed' WHERE id='link-1'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM media_assets WHERE id='asset-1'").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT source_status FROM blogger_media_sources WHERE id='link-1'").fetchone()[0], "removed")

    def test_source_relationships_are_scoped_to_owner_and_blog(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("""INSERT INTO blogger_media_sources(id,owner_id,blog_id,blogger_post_id,media_asset_id)
                VALUES('bad-link','owner-2','blog-2','post-1','asset-1')""")

    def test_worker_only_marks_missing_sources_removed_after_complete_verification(self):
        self.assertIn("const sourceSyncComplete=failedImageCount===0&&failedVideoCount===0", WORKER)
        self.assertIn("if(sourceSyncComplete)", WORKER)
        self.assertIn("source_status='removed'", WORKER)
        self.assertIn("A transient Blogger/network verification failure must never mark media as removed", WORKER)
        self.assertIn("linkedMediaCount:sourceAssets.length", WORKER)
        self.assertIn("20261210_blogger_media_source_sync.sql", DEPLOY)
        self.assertIn("blogger_media_sources", DEPLOY)


if __name__ == "__main__":
    unittest.main()
