import sqlite3
import unittest
from pathlib import Path


MIGRATION = Path(__file__).resolve().parents[1] / "worker" / "migrations" / "20261231_public_feed_generation.sql"


class PublicFeedGenerationMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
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

    def test_blog_connection_role_and_disconnect_advance_generation(self):
        start = self.revision()
        self.db.execute("INSERT INTO connected_blogs VALUES('b1','u1','ADMIN')")
        self.assertEqual(self.revision(), start + 1)
        self.db.execute("UPDATE connected_blogs SET role='READER' WHERE blog_id='b1'")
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


if __name__ == "__main__":
    unittest.main()
