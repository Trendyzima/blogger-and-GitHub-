"""Regression tests for the second layer of Testagram tenant ownership guards."""
import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
FIRST = ROOT / "worker/migrations/20261209_testagram_tenant_isolation.sql"
SECOND = ROOT / "worker/migrations/20261210_testagram_tenant_ownership_followup.sql"


class TenantOwnershipFollowupTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            PRAGMA foreign_keys = ON;
            CREATE TABLE users(id TEXT PRIMARY KEY);
            CREATE TABLE connected_blogs(
                blog_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id)
            );
            CREATE TABLE testagram_media_identities(
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id)
            );
            CREATE TABLE testagram_media_storage_destinations(
                id TEXT PRIMARY KEY,
                media_identity_id TEXT NOT NULL REFERENCES testagram_media_identities(id),
                provider TEXT NOT NULL DEFAULT 'blogger',
                blog_id TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                UNIQUE(media_identity_id,provider,blog_id)
            );
            CREATE TABLE media_assets(
                id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id),
                media_url TEXT NOT NULL, filename TEXT NOT NULL DEFAULT '',
                mime_type TEXT NOT NULL, bytes INTEGER, alt_text TEXT NOT NULL DEFAULT '',
                storage_provider TEXT NOT NULL DEFAULT 'blogger',
                UNIQUE(owner_id,blog_id,media_url)
            );
            CREATE TABLE media_upload_jobs(
                id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
                media_identity_id TEXT NOT NULL REFERENCES testagram_media_identities(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id),
                idempotency_key TEXT NOT NULL, request_fingerprint TEXT NOT NULL,
                status TEXT NOT NULL, media_asset_id TEXT REFERENCES media_assets(id)
            );
            CREATE TABLE blogger_post_owners(
                post_key TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id),
                blogger_post_id TEXT NOT NULL
            );
            CREATE TABLE blogger_public_posts(
                post_key TEXT PRIMARY KEY REFERENCES blogger_post_owners(post_key),
                owner_id TEXT NOT NULL REFERENCES users(id), blog_id TEXT NOT NULL,
                blogger_post_id TEXT NOT NULL
            );
            CREATE TABLE publish_requests(
                idempotency_key TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
                blog_id TEXT NOT NULL REFERENCES connected_blogs(blog_id),
                payload_hash TEXT NOT NULL, status TEXT NOT NULL
            );
            CREATE TABLE quote_posts(
                quote_post_key TEXT PRIMARY KEY REFERENCES blogger_post_owners(post_key),
                quoted_by TEXT NOT NULL REFERENCES users(id),
                original_post_key TEXT NOT NULL, original_title TEXT NOT NULL,
                original_author TEXT NOT NULL
            );
            INSERT INTO users VALUES ('alice'), ('bob');
            INSERT INTO connected_blogs VALUES ('alice-blog','alice'), ('bob-blog','bob');
            INSERT INTO testagram_media_identities VALUES ('alice-media','alice'), ('bob-media','bob');
        """)
        self.db.executescript(FIRST.read_text(encoding="utf-8"))
        self.db.executescript(SECOND.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def reject(self, sql, params=()):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(sql, params)

    def test_owner_can_create_storage_destination_and_publish_request(self):
        self.db.execute(
            "INSERT INTO testagram_media_storage_destinations(id,media_identity_id,blog_id) VALUES(?,?,?)",
            ("dest-a", "alice-media", "alice-blog"),
        )
        self.db.execute(
            "INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status) VALUES(?,?,?,?,?)",
            ("key-alice", "alice", "alice-blog", "hash", "processing"),
        )

    def test_media_destination_cannot_bind_another_members_blog(self):
        self.reject(
            "INSERT INTO testagram_media_storage_destinations(id,media_identity_id,blog_id) VALUES(?,?,?)",
            ("dest-x", "alice-media", "bob-blog"),
        )

    def test_publish_request_cannot_target_another_members_blog(self):
        self.reject(
            "INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status) VALUES(?,?,?,?,?)",
            ("key-x", "alice", "bob-blog", "hash", "processing"),
        )

    def test_public_post_must_match_canonical_owner_and_blogger_post_id(self):
        self.db.execute(
            "INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id) VALUES(?,?,?,?)",
            ("alice-post", "alice", "alice-blog", "post-1"),
        )
        self.db.execute(
            "INSERT INTO blogger_public_posts(post_key,owner_id,blog_id,blogger_post_id) VALUES(?,?,?,?)",
            ("alice-post", "alice", "alice-blog", "post-1"),
        )
        self.reject(
            "INSERT INTO blogger_public_posts(post_key,owner_id,blog_id,blogger_post_id) VALUES(?,?,?,?)",
            ("alice-post", "alice", "alice-blog", "post-foreign"),
        )
        self.reject(
            "UPDATE blogger_public_posts SET owner_id='bob',blog_id='bob-blog' WHERE post_key='alice-post'"
        )

    def test_quote_actor_must_own_quote_container_post(self):
        self.db.execute(
            "INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id) VALUES(?,?,?,?)",
            ("alice-post", "alice", "alice-blog", "post-1"),
        )
        self.db.execute(
            "INSERT INTO quote_posts(quote_post_key,quoted_by,original_post_key,original_title,original_author) VALUES(?,?,?,?,?)",
            ("alice-post", "alice", "bob-original", "Title", "Bob"),
        )
        self.reject(
            "UPDATE quote_posts SET quoted_by='bob' WHERE quote_post_key='alice-post'"
        )


if __name__ == "__main__":
    unittest.main()
