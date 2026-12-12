import re
import sqlite3
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class BloggerMediaImportUpsertTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        statements = re.findall(
            r'prepare\("(INSERT INTO media_assets\([^"]+)"\)\.bind',
            source,
        )
        # Draft synchronization imports only media references verified against
        # Blogger. It refreshes MIME/known byte metadata without replacing the
        # stable asset identity or erasing optional metadata supplied earlier.
        cls.sql = next(
            (
                statement for statement in statements
                if "mime_type=excluded.mime_type,bytes=COALESCE(excluded.bytes,media_assets.bytes)" in statement
            ),
            None,
        )
        if not cls.sql:
            raise AssertionError("Could not extract the verified Blogger media import upsert SQL")

    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("""
            CREATE TABLE media_assets (
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                blog_id TEXT NOT NULL,
                media_url TEXT NOT NULL,
                filename TEXT NOT NULL DEFAULT '',
                mime_type TEXT NOT NULL,
                bytes INTEGER,
                alt_text TEXT NOT NULL DEFAULT '',
                width INTEGER,
                height INTEGER,
                duration_seconds REAL,
                storage_provider TEXT NOT NULL DEFAULT 'blogger' CHECK(storage_provider='blogger'),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(owner_id,blog_id,media_url)
            )
        """)

    def tearDown(self):
        self.db.close()

    def insert(self, *, asset_id, filename, mime_type, bytes_value=None, alt_text=""):
        self.db.execute(
            self.sql,
            (
                asset_id, "member-1", "blog-1",
                "https://blogger.googleusercontent.com/video/test.mp4",
                filename, mime_type, bytes_value, alt_text,
            ),
        )

    def test_existing_media_metadata_is_updated_without_replacing_asset_identity(self):
        self.insert(
            asset_id="med_original", filename="Original filename",
            mime_type="video/mp4", bytes_value=100, alt_text="Original caption",
        )
        self.db.execute(
            "UPDATE media_assets SET width=640,height=360,duration_seconds=123.5 WHERE id='med_original'"
        )
        self.insert(
            asset_id="med_second", filename="New filename",
            mime_type="video/webm", bytes_value=200, alt_text="New caption",
        )
        row = self.db.execute("SELECT * FROM media_assets").fetchone()
        self.assertEqual(row["id"], "med_original")
        self.assertEqual(row["mime_type"], "video/webm")
        self.assertEqual(row["bytes"], 200)
        self.assertEqual(row["filename"], "Original filename")
        self.assertEqual(row["alt_text"], "Original caption")
        self.assertEqual(row["width"], 640)
        self.assertEqual(row["height"], 360)
        self.assertEqual(row["duration_seconds"], 123.5)
        self.assertEqual(row["storage_provider"], "blogger")

    def test_verified_import_updates_known_metadata_without_replacing_asset_identity(self):
        self.test_existing_media_metadata_is_updated_without_replacing_asset_identity()

    def test_missing_metadata_does_not_erase_existing_values(self):
        self.insert(
            asset_id="med_original", filename="Blogger video",
            mime_type="video/mp4", bytes_value=4096, alt_text="Existing caption",
        )
        self.db.execute(
            "UPDATE media_assets SET width=1280,height=720,duration_seconds=75 WHERE id='med_original'"
        )
        self.insert(
            asset_id="med_second", filename="Blogger video",
            mime_type="video/mp4", bytes_value=None,
        )
        row = self.db.execute("SELECT * FROM media_assets").fetchone()
        self.assertEqual(row["id"], "med_original")
        self.assertEqual(row["bytes"], 4096)
        self.assertEqual(row["alt_text"], "Existing caption")
        self.assertEqual(row["width"], 1280)
        self.assertEqual(row["height"], 720)
        self.assertEqual(row["duration_seconds"], 75)


if __name__ == "__main__":
    unittest.main()
