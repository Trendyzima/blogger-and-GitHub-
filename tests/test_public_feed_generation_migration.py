import sqlite3
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker" / "migrations" / "20261231_public_feed_generation.sql"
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

    def test_generation_migration_is_idempotent_after_existing_websub_schema(self):
        before = self.revision()
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.assertEqual(self.revision(), before)
        names = {
            row[0]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_public_feed_gen_%'"
            )
        }
        self.assertGreaterEqual(len(names), 10)


if __name__ == "__main__":
    unittest.main()
