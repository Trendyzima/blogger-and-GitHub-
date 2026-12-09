"""D1 tenant-isolation migration regression tests using SQLite's trigger engine."""
import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker/migrations/20261209_testagram_tenant_isolation.sql"


class TestagramTenantIsolationMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            PRAGMA foreign_keys = ON;
            CREATE TABLE users(id TEXT PRIMARY KEY);
            CREATE TABLE connected_blogs(
                blog_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id)
            );
            CREATE TABLE testagram_media_identities(
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id)
            );
            CREATE TABLE media_assets(
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL REFERENCES users(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id),
                media_url TEXT NOT NULL,
                UNIQUE(owner_id, blog_id, media_url)
            );
            CREATE TABLE media_upload_jobs(
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL REFERENCES users(id),
                media_identity_id TEXT NOT NULL REFERENCES testagram_media_identities(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id),
                media_asset_id TEXT REFERENCES media_assets(id)
            );
            CREATE TABLE blogger_post_owners(
                post_key TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL REFERENCES users(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id)
            );
            CREATE TABLE blogger_public_posts(
                post_key TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL REFERENCES users(id),
                blog_id TEXT NOT NULL
            );
            INSERT INTO users VALUES ('alice'), ('bob');
            INSERT INTO connected_blogs VALUES ('alice-blog', 'alice'), ('bob-blog', 'bob');
            INSERT INTO testagram_media_identities VALUES ('alice-media', 'alice'), ('bob-media', 'bob');
        """)
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def assert_rejected(self, statement, params=()):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(statement, params)

    def test_owner_can_register_asset_and_upload_job(self):
        self.db.execute(
            "INSERT INTO media_assets(id,owner_id,blog_id,media_url) VALUES(?,?,?,?)",
            ("asset-a", "alice", "alice-blog", "https://blogger.googleusercontent.com/a"),
        )
        self.db.execute(
            "INSERT INTO media_upload_jobs(id,owner_id,media_identity_id,blog_id,media_asset_id) VALUES(?,?,?,?,?)",
            ("job-a", "alice", "alice-media", "alice-blog", "asset-a"),
        )

    def test_member_cannot_write_media_to_another_members_blog(self):
        self.assert_rejected(
            "INSERT INTO media_assets(id,owner_id,blog_id,media_url) VALUES(?,?,?,?)",
            ("asset-x", "alice", "bob-blog", "https://blogger.googleusercontent.com/x"),
        )

    def test_upload_job_must_bind_one_owner_to_blog_and_media_identity(self):
        self.assert_rejected(
            "INSERT INTO media_upload_jobs(id,owner_id,media_identity_id,blog_id) VALUES(?,?,?,?)",
            ("job-x", "alice", "bob-media", "alice-blog"),
        )
        self.assert_rejected(
            "INSERT INTO media_upload_jobs(id,owner_id,media_identity_id,blog_id) VALUES(?,?,?,?)",
            ("job-y", "alice", "alice-media", "bob-blog"),
        )

    def test_upload_job_cannot_link_another_owners_asset(self):
        self.db.execute(
            "INSERT INTO media_assets(id,owner_id,blog_id,media_url) VALUES(?,?,?,?)",
            ("asset-b", "bob", "bob-blog", "https://blogger.googleusercontent.com/b"),
        )
        self.assert_rejected(
            "INSERT INTO media_upload_jobs(id,owner_id,media_identity_id,blog_id,media_asset_id) VALUES(?,?,?,?,?)",
            ("job-z", "alice", "alice-media", "alice-blog", "asset-b"),
        )

    def test_blogger_post_mirrors_cannot_cross_account_boundaries(self):
        self.assert_rejected(
            "INSERT INTO blogger_post_owners(post_key,owner_id,blog_id) VALUES(?,?,?)",
            ("post-x", "alice", "bob-blog"),
        )
        self.assert_rejected(
            "INSERT INTO blogger_public_posts(post_key,owner_id,blog_id) VALUES(?,?,?)",
            ("post-y", "alice", "bob-blog"),
        )

    def test_updates_cannot_transfer_owned_rows_to_another_member(self):
        self.db.execute(
            "INSERT INTO media_assets(id,owner_id,blog_id,media_url) VALUES(?,?,?,?)",
            ("asset-a", "alice", "alice-blog", "https://blogger.googleusercontent.com/a"),
        )
        self.assert_rejected(
            "UPDATE media_assets SET blog_id='bob-blog' WHERE id='asset-a'"
        )


if __name__ == "__main__":
    unittest.main()
