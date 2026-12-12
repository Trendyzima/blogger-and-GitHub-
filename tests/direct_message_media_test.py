import pathlib
import sqlite3
import unittest


class DirectMessageMediaMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript("""
            CREATE TABLE direct_messages(
                id TEXT PRIMARY KEY,
                sender_id TEXT NOT NULL,
                recipient_id TEXT NOT NULL
            );
            CREATE TABLE media_assets(
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                blog_id TEXT NOT NULL,
                UNIQUE(owner_id, blog_id, id)
            );
            CREATE UNIQUE INDEX idx_media_assets_owner_blog_id
                ON media_assets(owner_id, blog_id, id);
        """)
        migration = pathlib.Path(__file__).resolve().parents[1] / "worker/migrations/20261212_direct_message_media.sql"
        self.db.executescript(migration.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO direct_messages(id,sender_id,recipient_id) VALUES('msg1','sender','recipient')")
        self.db.execute("INSERT INTO media_assets(id,owner_id,blog_id) VALUES('med_sender','sender','blog1')")
        self.db.execute("INSERT INTO media_assets(id,owner_id,blog_id) VALUES('med_other','other','blog2')")

    def tearDown(self):
        self.db.close()

    def test_sender_owned_asset_can_be_attached(self):
        self.db.execute(
            "INSERT INTO direct_message_media(message_id,media_asset_id,owner_id,blog_id,position) VALUES(?,?,?,?,?)",
            ("msg1", "med_sender", "sender", "blog1", 0),
        )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM direct_message_media").fetchone()[0], 1)

    def test_other_users_asset_cannot_be_attached_to_sender_message(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO direct_message_media(message_id,media_asset_id,owner_id,blog_id,position) VALUES(?,?,?,?,?)",
                ("msg1", "med_other", "other", "blog2", 0),
            )

    def test_attachment_limit_is_four(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO direct_message_media(message_id,media_asset_id,owner_id,blog_id,position) VALUES(?,?,?,?,?)",
                ("msg1", "med_sender", "sender", "blog1", 4),
            )

    def test_deleting_message_cascades_its_media_references(self):
        self.db.execute(
            "INSERT INTO direct_message_media(message_id,media_asset_id,owner_id,blog_id,position) VALUES(?,?,?,?,?)",
            ("msg1", "med_sender", "sender", "blog1", 0),
        )
        self.db.execute("DELETE FROM direct_messages WHERE id='msg1'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM direct_message_media").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
