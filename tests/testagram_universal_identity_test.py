import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class TestagramUniversalIdentityTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript((ROOT / "worker" / "schema.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("usr_existing", "google-existing", "existing@example.test", 1, "Existing"),
        )
        self.db.executescript(
            (ROOT / "worker" / "migrations" / "20261209_testagram_universal_identity.sql").read_text(encoding="utf-8")
        )

    def tearDown(self):
        self.db.close()

    def test_migration_provisions_verified_email_and_media_identity_for_existing_users(self):
        email = self.db.execute(
            "SELECT user_id,email,is_primary,source FROM testagram_email_identities"
        ).fetchone()
        media = self.db.execute(
            "SELECT user_id,identity_key,status FROM testagram_media_identities"
        ).fetchone()
        self.assertEqual(email, ("usr_existing", "existing@example.test", 1, "google_oidc"))
        self.assertEqual(media, ("usr_existing", "testagram:user:usr_existing", "active"))

    def test_email_identity_is_unique_and_only_one_primary_email_is_allowed(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO testagram_email_identities(id,user_id,email,is_primary,verified_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)",
                ("eid_duplicate", "usr_existing", "EXISTING@example.test", 0),
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO testagram_email_identities(id,user_id,email,is_primary,verified_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)",
                ("eid_second", "usr_existing", "second@example.test", 1),
            )

    def test_one_media_identity_per_user_and_blogger_destinations_are_idempotent(self):
        identity_id = self.db.execute(
            "SELECT id FROM testagram_media_identities WHERE user_id='usr_existing'"
        ).fetchone()[0]
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO testagram_media_identities(id,user_id,identity_key) VALUES(?,?,?)",
                ("mid_duplicate", "usr_existing", "testagram:duplicate"),
            )
        values = ("msd_1", identity_id, "blogger", "1234567890123456789", "active")
        self.db.execute(
            "INSERT INTO testagram_media_storage_destinations(id,media_identity_id,provider,blog_id,status) VALUES(?,?,?,?,?)",
            values,
        )
        self.db.execute(
            "INSERT INTO testagram_media_storage_destinations(id,media_identity_id,provider,blog_id,status) VALUES(?,?,?,?,?) "
            "ON CONFLICT(media_identity_id,provider,blog_id) DO UPDATE SET status='active'",
            ("msd_retry", identity_id, "blogger", "1234567890123456789", "active"),
        )
        count = self.db.execute(
            "SELECT COUNT(*) FROM testagram_media_storage_destinations WHERE media_identity_id=?",
            (identity_id,),
        ).fetchone()[0]
        self.assertEqual(count, 1)

    def test_worker_provisions_and_exposes_unified_email_and_media_identities(self):
        worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        self.assertIn("emailOwner", worker)
        self.assertIn("testagram_email_identities", worker)
        self.assertIn("testagram_media_identities", worker)
        self.assertIn("emailIdentity:emailIdentity||null", worker)
        self.assertIn("mediaIdentity:mediaIdentity||null", worker)
        account_route = worker.split('if(p==="/api/me")', 1)[1].split('if(p==="/api/', 1)[0]
        self.assertNotIn("INSERT INTO testagram_media_identities", account_route)
        self.assertIn("SELECT id,identity_key,status,created_at FROM testagram_media_identities", account_route)
        callback_start = worker.index("if(!existingUser){", worker.index("const existingUser"))
        callback_end = worker.index("if(mobileCookie){", callback_start)
        account_creation = worker[callback_start:callback_end]
        self.assertIn("INSERT INTO testagram_media_identities", account_creation)
        upload_route = worker.split('if(p==="/api/media/upload"', 1)[1].split('if(p==="/api/media/upload-status"', 1)[0]
        self.assertIn("mail2bloggerAccessToken", upload_route)
        self.assertIn("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media", upload_route)
        self.assertIn("INSERT INTO media_upload_jobs", upload_route)
        self.assertNotIn("INSERT INTO testagram_media_storage_destinations", upload_route)
        self.assertNotIn("blogger.googleapis.com/upload", upload_route)
        self.assertIn("/api/media/upload-status", worker)

    def test_blogger_onboarding_migration_backfills_existing_grants_without_fabricating_blogs(self):
        self.db.execute(
            "INSERT INTO oauth_credentials(user_id,encrypted_refresh_token) VALUES(?,?)",
            ("usr_existing", "encrypted-test-token"),
        )
        self.db.execute(
            "INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)",
            ("1234567890123456789", "usr_existing", "Existing blog", "https://existing.example.test/", "author"),
        )
        migration = ROOT / "worker" / "migrations" / "20261209_google_login_blogger_onboarding.sql"
        self.db.executescript(migration.read_text(encoding="utf-8"))
        status = self.db.execute(
            "SELECT status FROM blogger_onboarding WHERE user_id=?",
            ("usr_existing",),
        ).fetchone()
        self.assertEqual(status, ("connected",))
        self.db.executescript(migration.read_text(encoding="utf-8"))
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM blogger_onboarding WHERE user_id='usr_existing'").fetchone()[0],
            1,
        )

    def test_blogger_authorization_requires_the_same_verified_google_identity(self):
        worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        google_start = worker.split('if(p==="/auth/google/start"){', 1)[1].split('if(p==="/auth/blogger/start"){', 1)[0]
        blogger_start = worker.split('if(p==="/auth/blogger/start"){', 1)[1].split('if(p==="/auth/google/callback"){', 1)[0]
        self.assertIn('scope:"openid email profile"', google_start)
        self.assertNotIn("auth/blogger", google_start)
        self.assertIn("https://www.googleapis.com/auth/blogger", blogger_start)
        self.assertIn("code_challenge_method:\"S256\"", blogger_start)
        self.assertIn("expectedUserId!==me.id", worker)
        self.assertIn("isSameVerifiedGoogleIdentity({sub:me.google_sub,email:me.email", worker)
        self.assertIn("emailVerified:Number(me.email_verified)===1", worker)
        self.assertIn("bloggerOnboarding:{status:resolvedOnboardingStatus", worker)
        self.assertIn("const resolvedOnboardingStatus=", worker)
        self.assertNotIn("DELETE FROM connected_blogs WHERE user_id=? AND blog_id=?", worker.split('if(p==="/api/me")', 1)[1].split('if(p==="/api/videos/sync"', 1)[0])
        self.assertIn("blogger_setup_required", worker)
        self.assertIn("ON CONFLICT(blog_id) DO UPDATE SET name=excluded.name,url=excluded.url,role=excluded.role WHERE connected_blogs.user_id=excluded.user_id", worker)

    def test_deployment_applies_identity_migration_and_probes_all_identity_tables(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        self.assertIn("worker/migrations/20261209_testagram_universal_identity.sql", workflow)
        self.assertIn("worker/migrations/20261209_blogger_media_upload_jobs.sql", workflow)
        self.assertIn("worker/migrations/20261209_google_login_blogger_onboarding.sql", workflow)
        self.assertIn("worker/migrations/20261215_blogger_google_identity_reverification.sql", workflow)
        self.assertIn("worker/migrations/20261215_blogger_google_identity_reverification.sql", workflow)
        self.assertIn("google_identity_verified_at", workflow)
        self.assertIn("blogger_onboarding", workflow)
        self.assertIn("media_upload_jobs", workflow)
        for table in ("testagram_email_identities", "testagram_media_identities", "testagram_media_storage_destinations"):
            self.assertIn(table, workflow)


if __name__ == "__main__":
    unittest.main()
