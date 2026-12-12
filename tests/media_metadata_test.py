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
            r'prepare\\("(INSERT INTO media_assets\\([^"]+)"\\)\\.bind',
            source,
        )
        # The current verified Blogger synchronization path intentionally updates
        # only the provider MIME type and verified byte count on an existing asset.
        cls.sql = next(
            (statement for statement in statements if "bytes=COALESCE(excluded.bytes,media_assets.bytes)" in statement),
            None,
        )
        if not cls.sql:
            raise AssertionError("Could not extract the verified Blogger media metadata upsert SQL")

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

    def insert(self, *, asset_id, mime_type, bytes_value=None):
        self.db.execute(
            self.sql,
            (
                asset_id, "member-1", "blog-1",
                "https://blogger.googleusercontent.com/video/test.mp4",
                "Blogger video", mime_type, bytes_value, "",
            ),
        )

    def test_existing_asset_identity_is_stable_and_verified_metadata_is_refreshed(self):
        self.insert(asset_id="med_original", mime_type="video/mp4", bytes_value=100)
        self.insert(asset_id="med_second", mime_type="video/webm", bytes_value=200)
        row = self.db.execute("SELECT * FROM media_assets").fetchone()
        self.assertEqual(row["id"], "med_original")
        self.assertEqual(row["mime_type"], "video/webm")
        self.assertEqual(row["bytes"], 200)
        self.assertEqual(row["storage_provider"], "blogger")

    def test_missing_byte_count_does_not_erase_verified_metadata(self):
        self.insert(asset_id="med_original", mime_type="video/mp4", bytes_value=100)
        self.insert(asset_id="med_second", mime_type="video/mp4")
        row = self.db.execute("SELECT * FROM media_assets").fetchone()
        self.assertEqual(row["id"], "med_original")
        self.assertEqual(row["bytes"], 100)


if __name__ == "__main__":
    unittest.main()
