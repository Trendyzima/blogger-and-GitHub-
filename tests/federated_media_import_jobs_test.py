import pathlib
import sqlite3
import unittest


class FederatedMediaImportJobsTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript("""
            CREATE TABLE users(id TEXT PRIMARY KEY);
            CREATE TABLE connected_blogs(blog_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id));
            INSERT INTO users(id) VALUES ('member-a');
            INSERT INTO connected_blogs(blog_id,user_id) VALUES ('12345678901','member-a');
        """)
        migration = pathlib.Path(__file__).parents[1] / "worker/migrations/20261213_federated_media_import_jobs.sql"
        self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def insert_job(self, **overrides):
        values = {
            "id": "fmi-1",
            "owner_id": "member-a",
            "blog_id": "12345678901",
            "object_id": "https://social.example/objects/1",
            "actor_url": "https://social.example/users/creator",
            "source_media_url": "https://media.example/files/image.jpg",
            "source_media_type": "image/jpeg",
            "source_media_name": "image.jpg",
            "media_class": "image",
            "destination_provider": "blogger_mail2blogger",
            "status": "queued",
            "visibility_snapshot": "public",
            "rights_confirmed_at": "2026-12-13T00:00:00Z",
            "rights_basis": "member-confirmed",
            "fingerprint": "a" * 64,
        }
        values.update(overrides)
        columns = ",".join(values)
        placeholders = ",".join("?" for _ in values)
        self.db.execute(
            f"INSERT INTO federated_media_import_jobs ({columns}) VALUES ({placeholders})",
            tuple(values.values()),
        )

    def test_import_job_is_metadata_only_and_idempotent(self):
        self.insert_job()
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job(id="fmi-duplicate")
        columns = {row[1] for row in self.db.execute("PRAGMA table_info(federated_media_import_jobs)")}
        self.assertNotIn("media_bytes", columns)
        self.assertNotIn("binary", columns)
        self.assertEqual(self.db.execute("SELECT status FROM federated_media_import_jobs").fetchone()[0], "queued")

    def test_only_public_visibility_is_accepted(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job(id="fmi-private", visibility_snapshot="followers")

    def test_status_and_provider_are_constrained(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job(id="fmi-bad-status", status="uploaded_without_verification")
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job(id="fmi-bad-provider", destination_provider="cloudflare_r2")

    def test_connected_blog_ownership_is_enforced(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job(id="fmi-wrong-blog", blog_id="99999999999")

    def test_verified_provider_reference_can_be_recorded(self):
        self.insert_job(status="verified", provider_asset_id="med-123",
                        provider_media_url="https://blogger.googleusercontent.com/img/a.jpg")
        row = self.db.execute(
            "SELECT status,provider_media_url FROM federated_media_import_jobs"
        ).fetchone()
        self.assertEqual(row[0], "verified")
        self.assertTrue(row[1].startswith("https://blogger.googleusercontent.com/"))


if __name__ == "__main__":
    unittest.main()
