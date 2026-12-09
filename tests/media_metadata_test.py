import re
import sqlite3
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class BloggerMediaMetadataUpsertTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        statements = re.findall(
            r'prepare\("(INSERT INTO media_assets\([^"]+)"\)\.bind',
            source,
        )
        # The direct-upload route has a smaller upsert that intentionally only
        # records verified binary metadata. This test targets the richer
        # registration upsert that preserves dimensions and duration.
        cls.sql = next(
            (statement for statement in statements if "duration_seconds=COALESCE" in statement),
            None,
        )
        if not cls.sql:
            raise AssertionError("Could not extract the Blogger media metadata upsert SQL")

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

    def insert(self, *, asset_id, filename, mime_type, bytes_value=None,
               alt_text="", width=None, height=None, duration=None):
        self.db.execute(
            self.sql,
            (
                asset_id, "member-1", "blog-1",
                "https://blogger.googleusercontent.com/video/test.mp4",
                filename, mime_type, bytes_value, alt_text, width, height, duration,
            ),
        )

    def test_existing_media_metadata_is_updated_without_replacing_asset_identity(self):
        self.insert(
            asset_id="med_original", filename="Blogger video", mime_type="video/mp4"
        )
        self.insert(
            asset_id="med_second", filename="Blogger video", mime_type="video/mp4",
            alt_text="Launch video", duration=123.5,
        )
        row = self.db.execute("SELECT * FROM media_assets").fetchone()
        self.assertEqual(row["id"], "med_original")
        self.assertEqual(row["alt_text"], "Launch video")
        self.assertEqual(row["duration_seconds"], 123.5)
        self.assertEqual(row["storage_provider"], "blogger")

    def test_missing_metadata_does_not_erase_existing_values(self):
        self.insert(
            asset_id="med_original", filename="Blogger video", mime_type="video/mp4",
            alt_text="Existing caption", width=640, height=360, duration=75,
        )
        self.insert(
            asset_id="med_second", filename="Updated video", mime_type="video/mp4",
        )
        row = self.db.execute("SELECT * FROM media_assets").fetchone()
        self.assertEqual(row["id"], "med_original")
        self.assertEqual(row["filename"], "Updated video")
        self.assertEqual(row["alt_text"], "Existing caption")
        self.assertEqual(row["width"], 640)
        self.assertEqual(row["height"], 360)
        self.assertEqual(row["duration_seconds"], 75)


if __name__ == "__main__":
    unittest.main()
