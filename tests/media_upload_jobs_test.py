import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class BloggerMediaUploadJobLedgerTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript((ROOT / "worker" / "schema.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("usr_media", "google-media", "media@example.test", 1, "Media"),
        )
        self.db.executescript((ROOT / "worker" / "migrations" / "20261209_testagram_universal_identity.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)",
            ("1234567890123456789", "usr_media", "Test blog", "https://example.blogspot.com/", "owner"),
        )
        self.media_identity = self.db.execute(
            "SELECT id FROM testagram_media_identities WHERE user_id='usr_media'"
        ).fetchone()[0]
        self.db.executescript((ROOT / "worker" / "migrations" / "20261209_blogger_media_upload_jobs.sql").read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def insert_job(self, key="upload-key-00000001", status="uploading"):
        self.db.execute(
            "INSERT INTO media_upload_jobs(id,owner_id,media_identity_id,blog_id,idempotency_key,request_fingerprint,status) VALUES(?,?,?,?,?,?,?)",
            ("mup_" + key, "usr_media", self.media_identity, "1234567890123456789", key, "fingerprint", status),
        )

    def test_same_member_cannot_create_two_jobs_for_one_idempotency_key(self):
        self.insert_job()
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job()

    def test_upload_lifecycle_accepts_only_known_states(self):
        self.insert_job(status="uploading")
        self.db.execute("UPDATE media_upload_jobs SET status='verifying' WHERE id='mup_upload-key-00000001'")
        self.db.execute("UPDATE media_upload_jobs SET status='unknown' WHERE id='mup_upload-key-00000001'")
        self.db.execute("UPDATE media_upload_jobs SET status='failed' WHERE id='mup_upload-key-00000001'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE media_upload_jobs SET status='complete' WHERE id='mup_upload-key-00000001'")

    def test_upload_jobs_are_owned_by_their_testagram_identity_and_blog(self):
        self.insert_job()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO media_upload_jobs(id,owner_id,media_identity_id,blog_id,idempotency_key,request_fingerprint,status) VALUES(?,?,?,?,?,?,?)",
                ("mup_wrong_blog", "usr_media", self.media_identity, "9999999999999999999", "upload-key-00000002", "fingerprint", "uploading"),
            )

    def test_migration_is_repeatable(self):
        self.db.executescript((ROOT / "worker" / "migrations" / "20261209_blogger_media_upload_jobs.sql").read_text(encoding="utf-8"))
        self.assertIsNotNone(self.db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='media_upload_jobs'").fetchone())

    def test_worker_enforces_stable_keys_and_prevents_parallel_duplicate_provider_uploads(self):
        worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        route = worker.split('if(p==="/api/media/upload"', 1)[1].split('if(p==="/api/media/upload-status"', 1)[0]
        self.assertIn('r.headers.get("idempotency-key")', route)
        self.assertIn("INSERT OR IGNORE INTO media_upload_jobs", route)
        self.assertIn("ownsReservation", route)
        self.assertIn('job.status==="uploading"&&!ownsReservation', route)
        self.assertIn("status='verified',media_asset_id=?", route)
        self.assertIn('if(p==="/api/media/upload-status"&&r.method==="GET")', worker)
        self.assertIn("WHERE j.owner_id=? AND j.idempotency_key=?", worker)

    def test_cloudflare_deploy_applies_and_probes_upload_ledger(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        self.assertIn("20261209_blogger_media_upload_jobs.sql", workflow)
        self.assertIn("media_upload_jobs", workflow)


if __name__ == "__main__":
    unittest.main()
