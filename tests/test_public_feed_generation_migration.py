import sqlite3
import unittest
from pathlib import Path


MIGRATION = Path(__file__).resolve().parents[1] / "worker" / "migrations" / "20261231_public_feed_generation.sql"


class PublicFeedGenerationMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE blogger_public_posts(
              post_key TEXT PRIMARY KEY, owner_id TEXT, blog_id TEXT, title TEXT,
              content_html TEXT, labels_json TEXT, published_at TEXT,
              source_updated_at TEXT, thumbnail_url TEXT, has_video INTEGER
            );
            CREATE TABLE testagram_native_posts(
              post_key TEXT PRIMARY KEY, owner_id TEXT, title TEXT, content_html TEXT,
              labels_json TEXT, published_at TEXT, status TEXT
            );
            CREATE TABLE youtube_public_videos(
              canonical_url TEXT PRIMARY KEY, owner_id TEXT, title TEXT, description TEXT,
              published_at TEXT, thumbnail_url TEXT, privacy_status TEXT, embeddable INTEGER,
              is_testagram_upload INTEGER, excluded_at TEXT, metadata_refreshed_at TEXT
            );
            CREATE TABLE connected_blogs(blog_id TEXT PRIMARY KEY, user_id TEXT, role TEXT);
            CREATE TABLE member_profile_controls(user_id TEXT PRIMARY KEY, is_private INTEGER);
            CREATE TABLE users(id TEXT PRIMARY KEY, display_name TEXT, avatar_url TEXT);
            CREATE TABLE member_profile_branding(user_id TEXT PRIMARY KEY, avatar_url TEXT);
            CREATE TABLE testagram_profiles(user_id TEXT PRIMARY KEY, handle TEXT, bio TEXT);
            CREATE TABLE social_profiles(user_id TEXT PRIMARY KEY, blogger_profile_url TEXT);
        """)
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def revision(self):
        return self.db.execute(
            "SELECT revision FROM blogger_public_feed_revision WHERE id=1"
        ).fetchone()[0]

    def test_blogger_insert_update_delete_advance_generation(self):
        start = self.revision()
        self.db.execute(
            "INSERT INTO blogger_public_posts VALUES(?,?,?,?,?,?,?,?,?,?)",
            ("p1", "u1", "b1", "title", "body", "[]", "2026-12-31", "2026-12-31", None, 0),
        )
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("UPDATE blogger_public_posts SET content_html='edited' WHERE post_key='p1'")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("UPDATE blogger_public_posts SET content_html='edited' WHERE post_key='p1'")
        self.assertEqual(self.revision(), start + 2, "no-op update must not churn generation")
        self.db.execute("DELETE FROM blogger_public_posts WHERE post_key='p1'")
        self.assertEqual(self.revision(), start + 3)

    def test_native_and_youtube_publication_visibility_changes_advance(self):
        start = self.revision()
        self.db.execute(
            "INSERT INTO testagram_native_posts VALUES(?,?,?,?,?,?,?)",
            ("n1", "u1", "title", "body", "[]", "2026-12-31", "published"),
        )
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("UPDATE testagram_native_posts SET status='deleted' WHERE post_key='n1'")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute(
            "INSERT INTO youtube_public_videos VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            ("https://youtube.test/v1", "u1", "title", "desc", "2026-12-31", None, "public", 1, 1, None, "2026-12-31"),
        )
        self.assertEqual(self.revision(), start + 3)
        self.db.execute("UPDATE youtube_public_videos SET privacy_status='private' WHERE canonical_url='https://youtube.test/v1'")
        self.assertEqual(self.revision(), start + 4)

    def test_blog_ownership_and_profile_privacy_advance(self):
        start = self.revision()
        self.db.execute("INSERT INTO connected_blogs VALUES('b1','u1','ADMIN')")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("UPDATE connected_blogs SET role='READER' WHERE blog_id='b1'")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("DELETE FROM connected_blogs WHERE blog_id='b1'")
        self.assertEqual(self.revision(), start + 3)
        self.db.execute("INSERT INTO member_profile_controls VALUES('u1',0)")
        self.assertEqual(self.revision(), start + 4)
        self.db.execute("UPDATE member_profile_controls SET is_private=1 WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 5)

    def test_author_display_and_avatar_changes_advance(self):
        start = self.revision()
        self.db.execute("INSERT INTO users VALUES('u1','Before',NULL)")
        self.assertEqual(self.revision(), start)
        self.db.execute("UPDATE users SET display_name='After' WHERE id='u1'")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("INSERT INTO member_profile_branding VALUES('u1','avatar-a')")
        self.assertEqual(self.revision(), start + 2)
        self.db.execute("UPDATE member_profile_branding SET avatar_url='avatar-b' WHERE user_id='u1'")
        self.assertEqual(self.revision(), start + 3)


if __name__ == "__main__":
    unittest.main()
