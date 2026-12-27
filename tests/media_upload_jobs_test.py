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
        upload_columns = {row[1] for row in self.db.execute("PRAGMA table_info(media_upload_jobs)")}
        if "provider_marker" not in upload_columns:
            self.db.executescript((ROOT / "worker" / "migrations" / "20261209_blogger_media_upload_reconciliation.sql").read_text(encoding="utf-8"))
        self.db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_media_upload_jobs_provider_marker ON media_upload_jobs(provider_marker) WHERE provider_marker IS NOT NULL")
        self.db.executescript((ROOT / "worker" / "migrations" / "20261209_blogger_media_upload_fingerprint_guard.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "worker" / "migrations" / "20261212_blogger_mail2blogger.sql").read_text(encoding="utf-8"))
        upload_columns = {row[1] for row in self.db.execute("PRAGMA table_info(media_upload_jobs)")}
        if "ingestion_method" not in upload_columns:
            self.db.executescript((ROOT / "worker" / "migrations" / "20261212_blogger_mail2blogger_job_columns.sql").read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def insert_job(self, key="upload-key-00000001", status="uploading"):
        self.db.execute(
            "INSERT INTO media_upload_jobs(id,owner_id,media_identity_id,blog_id,idempotency_key,request_fingerprint,status) VALUES(?,?,?,?,?,?,?)",
            ("mup_" + key, "usr_media", self.media_identity, "1234567890123456789", key, "fingerprint", status),
        )

    def test_fresh_schema_includes_upload_session_reconciliation_columns(self):
        fresh = sqlite3.connect(":memory:")
        fresh.execute("PRAGMA foreign_keys=ON")
        fresh.executescript((ROOT / "worker" / "schema.sql").read_text(encoding="utf-8"))
        columns = {row[1] for row in fresh.execute("PRAGMA table_info(media_upload_jobs)")}
        self.assertTrue({"provider_marker", "media_kind", "mime_type", "filename", "bytes", "alt_text", "ingestion_method", "provider_message_id", "request_fingerprint"}.issubset(columns))
        tables = {row[0] for row in fresh.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertTrue({"blogger_mail_credentials", "blogger_mail2blogger_settings"}.issubset(tables))
        fresh.close()

    def test_mail2blogger_credentials_and_addresses_are_encrypted_at_rest(self):
        credential_columns = {row[1] for row in self.db.execute("PRAGMA table_info(blogger_mail_credentials)")}
        settings_columns = {row[1] for row in self.db.execute("PRAGMA table_info(blogger_mail2blogger_settings)")}
        self.assertIn("encrypted_refresh_token", credential_columns)
        self.assertNotIn("refresh_token", credential_columns)
        self.assertIn("encrypted_email_address", settings_columns)
        self.assertNotIn("email_address", settings_columns)
        self.assertIn("draft_mode_confirmed_at", settings_columns)
        self.db.execute(
            "INSERT INTO blogger_mail_credentials(user_id,encrypted_refresh_token,granted_scopes) VALUES(?,?,?)",
            ("usr_media", "ciphertext-refresh-token", "https://www.googleapis.com/auth/gmail.send"),
        )
        self.db.execute(
            "INSERT INTO blogger_mail2blogger_settings(user_id,blog_id,encrypted_email_address,draft_mode_confirmed_at) VALUES(?,?,?,CURRENT_TIMESTAMP)",
            ("usr_media", "1234567890123456789", "ciphertext-mail2blogger-address"),
        )
        self.assertEqual(self.db.execute("SELECT encrypted_refresh_token FROM blogger_mail_credentials WHERE user_id='usr_media'").fetchone()[0], "ciphertext-refresh-token")
        self.assertEqual(self.db.execute("SELECT encrypted_email_address FROM blogger_mail2blogger_settings WHERE user_id='usr_media'").fetchone()[0], "ciphertext-mail2blogger-address")

    def test_media_upload_jobs_include_mail2blogger_reconciliation_fields(self):
        columns = {row[1] for row in self.db.execute("PRAGMA table_info(media_upload_jobs)")}
        self.assertTrue({"ingestion_method", "provider_message_id", "provider_marker", "request_fingerprint"}.issubset(columns))
        self.insert_job()
        self.db.execute(
            "UPDATE media_upload_jobs SET ingestion_method='mail2blogger',provider_message_id='gmail-message-id',provider_marker='testagram-upload-marker' WHERE id='mup_upload-key-00000001'"
        )
        row = self.db.execute("SELECT ingestion_method,provider_message_id,provider_marker FROM media_upload_jobs WHERE id='mup_upload-key-00000001'").fetchone()
        self.assertEqual(row, ("mail2blogger", "gmail-message-id", "testagram-upload-marker"))

    def test_mail2blogger_migration_is_repeatable(self):
        migration = (ROOT / "worker" / "migrations" / "20261212_blogger_mail2blogger.sql").read_text(encoding="utf-8")
        self.db.executescript(migration)
        self.db.executescript(migration)
        self.assertIsNotNone(self.db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='blogger_mail_credentials'").fetchone())
        self.assertIsNotNone(self.db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='blogger_mail2blogger_settings'").fetchone())

    def test_legacy_upload_jobs_gain_mail2blogger_columns(self):
        legacy = sqlite3.connect(":memory:")
        legacy.execute("CREATE TABLE media_upload_jobs(id TEXT PRIMARY KEY,owner_id TEXT,media_identity_id TEXT,blog_id TEXT,idempotency_key TEXT,request_fingerprint TEXT,provider_marker TEXT,status TEXT)")
        migration = (ROOT / "worker" / "migrations" / "20261212_blogger_mail2blogger_job_columns.sql").read_text(encoding="utf-8")
        legacy.executescript(migration)
        columns = {row[1] for row in legacy.execute("PRAGMA table_info(media_upload_jobs)")}
        self.assertTrue({"ingestion_method", "provider_message_id", "provider_marker"}.issubset(columns))
        legacy.close()

    def test_db_init_and_deploy_apply_upload_unique_guards_after_schema(self):
        package = (ROOT / "package.json").read_text(encoding="utf-8")
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        self.assertIn("CREATE UNIQUE INDEX IF NOT EXISTS idx_media_upload_jobs_provider_marker", package)
        self.assertIn("20261209_blogger_media_upload_fingerprint_guard.sql", package)
        self.assertIn("20261212_blogger_mail2blogger.sql", package)
        self.assertIn("20261212_blogger_mail2blogger_job_columns.sql", package)
        self.assertIn("CREATE UNIQUE INDEX IF NOT EXISTS idx_media_upload_jobs_provider_marker", workflow)
        self.assertIn("SELECT provider_marker,media_kind,mime_type,filename,bytes,alt_text FROM media_upload_jobs LIMIT 0", workflow)
        self.assertIn("20261212_blogger_mail2blogger.sql", workflow)
        self.assertIn("20261212_blogger_mail2blogger_job_columns.sql", workflow)
        self.assertIn("SELECT ingestion_method,provider_message_id FROM media_upload_jobs LIMIT 0", workflow)

    def test_same_member_cannot_create_two_jobs_for_one_idempotency_key(self):
        self.insert_job()
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job()

    def test_same_member_cannot_reserve_same_fingerprint_with_a_different_key(self):
        self.insert_job(key="upload-key-00000001")
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job(key="upload-key-00000002")
        self.db.execute("UPDATE media_upload_jobs SET status='failed' WHERE id='mup_upload-key-00000001'")
        self.insert_job(key="upload-key-00000003")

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

    def test_fingerprint_guard_migration_preserves_best_duplicate_and_retires_others(self):
        self.db.execute("DROP INDEX idx_media_upload_jobs_owner_fingerprint_active")
        self.insert_job(key="upload-key-duplicate-01", status="unknown")
        self.insert_job(key="upload-key-duplicate-02", status="verified")
        self.db.execute(
            "INSERT INTO media_assets(id,owner_id,blog_id,media_url,filename,mime_type,bytes) VALUES(?,?,?,?,?,?,?)",
            ("med_verified", "usr_media", "1234567890123456789", "https://blogger.googleusercontent.com/video/test.mp4", "test.mp4", "video/mp4", 1024),
        )
        self.db.execute(
            "UPDATE media_upload_jobs SET provider_post_id='blogger-post-orphaned',error_code='old_reconciliation_warning' WHERE id='mup_upload-key-duplicate-01'"
        )
        self.db.execute(
            "UPDATE media_upload_jobs SET provider_post_id='blogger-post-verified',media_asset_id='med_verified' WHERE id='mup_upload-key-duplicate-02'"
        )
        migration = (ROOT / "worker" / "migrations" / "20261209_blogger_media_upload_fingerprint_guard.sql").read_text(encoding="utf-8")
        self.db.executescript(migration)
        rows = {row[0]: row[1:] for row in self.db.execute(
            "SELECT id,status,provider_post_id,media_asset_id FROM media_upload_jobs WHERE id IN ('mup_upload-key-duplicate-01','mup_upload-key-duplicate-02')"
        )}
        self.assertEqual(rows["mup_upload-key-duplicate-02"], ("verified", "blogger-post-verified", "med_verified"))
        self.assertEqual(rows["mup_upload-key-duplicate-01"], ("failed", "blogger-post-orphaned", None))
        retired = self.db.execute("SELECT error_code FROM media_upload_jobs WHERE id='mup_upload-key-duplicate-01'").fetchone()[0]
        self.assertEqual(retired, "duplicate_fingerprint_superseded")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM media_assets WHERE id='med_verified'").fetchone()[0], 1)
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_job(key="upload-key-duplicate-03")
        self.db.executescript(migration)
        self.db.execute("UPDATE media_upload_jobs SET status='failed' WHERE id='mup_upload-key-duplicate-02'")
        self.insert_job(key="upload-key-duplicate-04")

    def test_migration_is_repeatable(self):
        self.db.executescript((ROOT / "worker" / "migrations" / "20261209_blogger_media_upload_jobs.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "worker" / "migrations" / "20261212_blogger_mail2blogger.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "worker" / "migrations" / "20261212_blogger_mail2blogger.sql").read_text(encoding="utf-8"))
        self.assertIsNotNone(self.db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='media_upload_jobs'").fetchone())

    def test_reconciliation_metadata_migration_adds_provider_marker_and_original_file_details(self):
        migration = (ROOT / "worker" / "migrations" / "20261209_blogger_media_upload_reconciliation.sql").read_text(encoding="utf-8")
        legacy = sqlite3.connect(":memory:")
        legacy.execute("CREATE TABLE media_upload_jobs(id TEXT PRIMARY KEY,owner_id TEXT,media_identity_id TEXT,blog_id TEXT,idempotency_key TEXT,request_fingerprint TEXT,status TEXT,provider_post_id TEXT,media_asset_id TEXT,error_code TEXT,created_at TEXT,updated_at TEXT)")
        legacy.executescript(migration)
        columns = {row[1] for row in legacy.execute("PRAGMA table_info(media_upload_jobs)")}
        self.assertTrue({"provider_marker", "media_kind", "mime_type", "filename", "bytes", "alt_text"}.issubset(columns))
        legacy.execute("INSERT INTO media_upload_jobs(id,status,provider_marker,media_kind,mime_type,filename,bytes) VALUES('mup_reconcile','unknown','tgup_stable_marker','video','video/mp4','sample.mp4',4069149)")
        with self.assertRaises(sqlite3.IntegrityError):
            legacy.execute("INSERT INTO media_upload_jobs(id,status,provider_marker) VALUES('mup_reconcile_duplicate','unknown','tgup_stable_marker')")
        legacy.close()

    def test_worker_reconciles_mail2blogger_images_and_editor_video_drafts(self):
        worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        self.assertIn("async function reconcileMediaUploadJob", worker)
        self.assertIn("async function reconcileMail2BloggerUploadJob", worker)
        self.assertIn('if(p==="/api/media/upload"&&r.method==="POST"){', worker)
        self.assertIn("buildMail2BloggerMimeMessage", worker)
        self.assertIn("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media", worker)
        self.assertIn("emailAccepted:true", worker)
        self.assertIn("encrypted_email_address", worker)
        self.assertIn("encrypted_refresh_token", worker)
        self.assertIn('if(p==="/api/media/upload-session"&&r.method==="POST"){', worker)
        self.assertIn("binaryUploaded:false", worker)
        self.assertIn("status='verified'", worker)
        ui = (ROOT / "src" / "main.tsx").read_text(encoding="utf-8")
        self.assertNotIn("uploadLocalMediaToBlogger", ui)
        self.assertIn("Testagram post video", ui)
        self.assertIn("Testagram post photo", ui)
        self.assertIn("BloggerMediaPicker", ui)
        self.assertIn("BloggerMail2BloggerSettings", ui)
        self.assertIn("Only verified Blogger assets can be published.", ui)
        orchestrator = (ROOT / "src" / "media-upload-orchestrator.ts").read_text(encoding="utf-8")
        picker = (ROOT / "src" / "BloggerMediaPicker.tsx").read_text(encoding="utf-8")
        self.assertIn("/api/media/upload", orchestrator)
        self.assertIn("/api/media/upload-session", orchestrator)
        self.assertIn("prepareBloggerMediaUpload", orchestrator)
        self.assertIn("verifyBloggerMediaUpload", orchestrator)
        self.assertIn("deliveryMode: \"mail2blogger\"", orchestrator)
        self.assertIn("deliveryMode: \"blogger_editor\"", orchestrator)
        self.assertIn("writePending(result,purpose,ownerId)", picker)
        self.assertIn("autoVerifyKey.current", picker)
        self.assertIn("Synchronize selected draft", ui)
        self.assertIn("Synchronize selected published post", ui)
        self.assertIn("/api/media/blogger-drafts?blogId=", ui)
        self.assertIn("/api/media/draft-sync", orchestrator)
        self.assertIn("Verified Blogger photo selected for this post.", ui)
        self.assertIn("Verified Blogger-native video selected for this post.", ui)

    def test_worker_uses_only_bounded_gmail_mail2blogger_for_image_bytes(self):
        worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        route = worker.split('if(p==="/api/media/upload"&&r.method==="POST"){', 1)[1].split('if(p==="/api/media/upload-status"&&r.method==="GET"){', 1)[0]
        self.assertIn("buildMail2BloggerMimeMessage", route)
        self.assertIn("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media", route)
        self.assertIn("mail2bloggerAccessToken", route)
        self.assertIn("readBoundedRequestBody", route)
        self.assertIn("emailAccepted:true", route)
        self.assertNotIn("blogger.googleapis.com/upload", route)
        self.assertNotIn("createBloggerMultipartStream", route)
        self.assertNotIn("Content-Transfer-Encoding: binary", route)
        self.assertIn('if(p==="/api/media/upload-status"&&r.method==="GET")', worker)
        self.assertIn("WHERE j.owner_id=? AND j.idempotency_key=?", worker)
        self.assertIn("Direct Blogger URL registration is disabled", worker)

    def test_fingerprint_status_reconciliation_reloads_by_fingerprint_not_empty_idempotency_key(self):
        worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        status_route = worker.split('if(p==="/api/media/upload-status"', 1)[1].split('if(p==="/api/media/draft-sync"', 1)[0]
        self.assertIn('const key=u.searchParams.get("key")||"",fingerprint=u.searchParams.get("fingerprint")||""', status_route)
        self.assertIn("ORDER BY CASE WHEN j.status IN ('uploading','verifying','verified','unknown') THEN 0 ELSE 1 END,j.updated_at DESC LIMIT 1", status_route)
        self.assertIn('row=key\n     ?await e.DB.prepare(selectUpload+"WHERE j.owner_id=? AND j.idempotency_key=?")', status_route)
        self.assertIn(' :await e.DB.prepare(selectUpload+"WHERE j.owner_id=? AND j.request_fingerprint=? ORDER BY CASE WHEN j.status IN (\'uploading\',\'verifying\',\'verified\',\'unknown\') THEN 0 ELSE 1 END,j.updated_at DESC LIMIT 1")', status_route)
        self.assertIn('if(!row)return json({uploadStatus:"not_found"},404);', status_route)

    def test_all_blogger_workflows_read_blog_id_from_repository_secrets(self):
        workflows = [
            ROOT / ".github" / "workflows" / "deploy-worker.yml",
            ROOT / ".github" / "workflows" / "publish-to-blogger.yml",
            ROOT / ".github" / "workflows" / "scheduled-editorial.yml",
        ]
        for path in workflows:
            source = path.read_text(encoding="utf-8")
            self.assertIn("secrets.BLOGGER_BLOG_ID", source, str(path))
            self.assertNotIn("vars.BLOGGER_BLOG_ID", source, str(path))

        frontend_workflow = (ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
        self.assertNotIn("secrets.BLOGGER_BLOG_ID", frontend_workflow)
        self.assertNotIn("VITE_BLOGGER_BLOG_ID", frontend_workflow)

    def test_cloudflare_deploy_applies_and_probes_upload_ledger(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        self.assertIn("20261209_blogger_media_upload_jobs.sql", workflow)
        self.assertIn("media_upload_jobs", workflow)
        self.assertIn("20261209_blogger_media_upload_fingerprint_guard.sql", workflow)
        self.assertIn("SELECT provider_marker,media_kind,mime_type,filename,bytes,alt_text FROM media_upload_jobs LIMIT 0", workflow)
        schema_step = workflow.index("--file=worker/schema.sql")
        guard_step = workflow.index("--file=worker/migrations/20261209_blogger_media_upload_fingerprint_guard.sql")
        deploy_step = workflow.index('npx wrangler deploy --name "$PRODUCTION_WORKER_SERVICE" --secrets-file')
        self.assertLess(schema_step, guard_step)
        self.assertLess(guard_step, deploy_step)


if __name__ == "__main__":
    unittest.main()
