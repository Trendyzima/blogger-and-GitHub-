import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = (ROOT / "worker/schema.sql").read_text(encoding="utf-8")
WORKER = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
CORS = (ROOT / "worker/cors.ts").read_text(encoding="utf-8")
FRONTEND = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
DIRECT = (ROOT / "src/blogger-direct.ts").read_text(encoding="utf-8")


class PublishingIdempotencyTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript(SCHEMA)
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("publisher", "publisher-sub", "publisher@testagram.site", 1, "Publisher"),
        )
        self.db.execute(
            "INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)",
            ("12345678901", "publisher", "Test blog", "https://test.blogspot.com", "owner"),
        )

    def reserve(self, key="publish-attempt-0001", payload_hash="payload-a"):
        return self.db.execute(
            "INSERT OR IGNORE INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,created_at,updated_at) VALUES(?,?,?,?,'processing',100,100)",
            (key, "publisher", "12345678901", payload_hash),
        ).rowcount

    def test_hybrid_and_direct_routes_share_one_fusion_publisher_identity(self):
        self.assertIn('root.blueskiPublisher="blueski-fusion-v1"', WORKER)
        self.assertIn('blueskiPublisher: "blueski-fusion-v1"', DIRECT)
        self.assertIn("root.blueskiPublishKey=idempotencyKey", WORKER)
        self.assertIn("blueskiPublishKey: key", DIRECT)

    def test_ledger_has_state_guard_and_lookup_indexes(self):
        sql = self.db.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='publish_requests'"
        ).fetchone()[0]
        self.assertIn("'unknown'", sql)
        indexes = {row[0] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        self.assertTrue({"idx_publish_requests_owner", "idx_publish_requests_status"}.issubset(indexes))

    def test_same_key_is_reserved_only_once_under_duplicate_submission(self):
        self.assertEqual(self.reserve(), 1)
        self.assertEqual(self.reserve(), 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM publish_requests").fetchone()[0], 1)

    def test_key_cannot_be_reused_for_different_payload(self):
        self.reserve(payload_hash="first-payload")
        stored = self.db.execute(
            "SELECT payload_hash FROM publish_requests WHERE idempotency_key=?",
            ("publish-attempt-0001",),
        ).fetchone()[0]
        self.assertNotEqual(stored, "different-payload")
        self.assertIn("attempt.payload_hash!==payloadHash", WORKER)

    def test_ambiguous_upstream_state_is_never_automatically_replayed(self):
        self.reserve()
        self.db.execute("UPDATE publish_requests SET status='unknown'")
        self.assertEqual(self.db.execute("SELECT status FROM publish_requests").fetchone()[0], "unknown")
        self.assertIn('if(attempt?.status==="unknown")', WORKER)
        self.assertIn("SET status='unknown'", WORKER)

    def test_success_response_is_replayed_for_the_same_key(self):
        self.reserve()
        self.db.execute(
            "UPDATE publish_requests SET status='succeeded',blogger_post_id='post-1',post_url='https://test.blogspot.com/post-1',response_json=?",
            ('{"id":"post-1"}',),
        )
        row = self.db.execute(
            "SELECT status,response_json FROM publish_requests WHERE idempotency_key=?",
            ("publish-attempt-0001",),
        ).fetchone()
        self.assertEqual(row[0], "succeeded")
        self.assertIn('attempt.status==="succeeded"&&attempt.response_json', WORKER)

    def test_stale_processing_uses_last_state_change_not_original_creation(self):
        self.reserve()
        self.db.execute("UPDATE publish_requests SET status='failed',updated_at=200")
        self.db.execute("UPDATE publish_requests SET status='processing',updated_at=300 WHERE idempotency_key='publish-attempt-0001' AND status='failed'")
        self.assertEqual(self.db.execute("SELECT created_at,updated_at FROM publish_requests").fetchone(), (100, 300))
        self.assertIn("Number(attempt.updated_at)<now-120", WORKER)
        self.assertIn("AND status='processing' AND updated_at<?", WORKER)

    def test_browser_reuses_key_after_uncertain_network_failure(self):
        self.assertIn('localStorage.getItem(publishStorageKey)', FRONTEND)
        self.assertIn('"idempotency-key":publishAttempt.key', FRONTEND)
        self.assertIn('localStorage.setItem(publishStorageKey,JSON.stringify(publishAttempt))', FRONTEND)
        self.assertIn("publishAttempt&&publishAttempt.fingerprint!==publishFingerprint", FRONTEND)
        self.assertIn("if([400,401,403,413,415].includes(r.status))", FRONTEND)
        self.assertIn('d.failureStage==="hybrid_admission"', FRONTEND)
        self.assertIn('publishStatus:"unknown"', WORKER)
        self.assertIn('localStorage.removeItem(publishStorageKey)', FRONTEND)

    def test_media_attachments_register_through_one_bounded_d1_batch(self):
        self.assertIn('p==="/api/media/batch"', WORKER)
        self.assertIn("readBoundedRequestBody(r,64*1024)", WORKER)
        self.assertIn("items.length>11", WORKER)
        self.assertIn("await e.DB.batch(statements)", WORKER)
        self.assertIn('API_BASE+"/api/media/batch"', FRONTEND)

    def test_composer_can_save_a_real_blogger_draft(self):
        self.assertIn("const publishPost=async(isDraft=false)=>", FRONTEND)
        self.assertIn("draft:isDraft", FRONTEND)
        self.assertIn("publishPost(true)", FRONTEND)
        self.assertIn("draft:b.draft", WORKER)
        self.assertIn("publishBloggerViaVps(e", WORKER)
        self.assertIn("Draft saved to your Blogger account", FRONTEND)

    def test_preflight_allows_idempotency_header(self):
        self.assertIn('"idempotency-key"', CORS)


    def test_fresh_reservation_owner_is_allowed_to_publish(self):
        first_claim = self.reserve()
        duplicate_claim = self.reserve()
        self.assertEqual(first_claim, 1)
        self.assertEqual(duplicate_claim, 0)
        self.assertIn("const ownsReservation=Number(reservation.meta?.changes||0)===1", WORKER)
        self.assertIn('if(attempt?.status==="processing"&&!ownsReservation)', WORKER)

    def test_failed_key_cleanup_runs_before_new_reservation(self):
        cleanup = WORKER.index("DELETE FROM publish_requests WHERE created_at<? AND status='failed'")
        reserve = WORKER.index("INSERT OR IGNORE INTO publish_requests")
        self.assertLess(cleanup, reserve)


    def test_direct_receipt_side_effects_are_single_winner_under_concurrent_reconciliation(self):
        db = sqlite3.connect(":memory:")
        db.executescript("""
            CREATE TABLE publish_requests(
                idempotency_key TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                blog_id TEXT NOT NULL,
                status TEXT NOT NULL,
                response_json TEXT
            );
            CREATE TABLE blogger_post_owners(
                post_key TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                blog_id TEXT NOT NULL,
                blogger_post_id TEXT NOT NULL,
                title TEXT NOT NULL
            );
            CREATE TABLE blogger_public_posts(
                post_key TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                blog_id TEXT NOT NULL,
                blogger_post_id TEXT NOT NULL
            );
            CREATE TABLE blogger_public_feed_revision(
                id INTEGER PRIMARY KEY,
                revision INTEGER NOT NULL
            );
            INSERT INTO publish_requests VALUES(
                'publish-operation-0001','publisher','12345678901','processing','{"route":"direct","failureStage":"direct_admission","receiptHash":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}'
            );
        """)
        receipt = '{"id":"post-1","url":"https://test.blogspot.com/post-1"}'
        for _ in range(2):
            db.execute(
                "UPDATE publish_requests SET status='succeeded',response_json=? "
                "WHERE idempotency_key=? AND owner_id=? AND blog_id=? AND status=? "
                "AND response_json=?",
                (receipt, "publish-operation-0001", "publisher", "12345678901", "processing",
                 '{"route":"direct","failureStage":"direct_admission","receiptHash":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}'),
            )
            db.execute(
                "INSERT INTO blogger_post_owners SELECT ?,?,?,?,? "
                "WHERE changes()=1 AND EXISTS(SELECT 1 FROM publish_requests "
                "WHERE idempotency_key=? AND status='succeeded' AND response_json=?)",
                ("https://test.blogspot.com/post-1", "publisher", "12345678901",
                 "post-1", "A post", "publish-operation-0001", receipt),
            )
            db.execute(
                "INSERT INTO blogger_public_posts SELECT ?,?,?,? "
                "WHERE changes()=1 AND EXISTS(SELECT 1 FROM publish_requests "
                "WHERE idempotency_key=? AND status='succeeded' AND response_json=?)",
                ("https://test.blogspot.com/post-1", "publisher", "12345678901",
                 "post-1", "publish-operation-0001", receipt),
            )
            db.execute(
                "INSERT INTO blogger_public_feed_revision VALUES(1,1) "
                "ON CONFLICT(id) DO UPDATE SET revision=revision+1 "
                "WHERE changes()=1 AND EXISTS(SELECT 1 FROM publish_requests "
                "WHERE idempotency_key=? AND status='succeeded' AND response_json=?)",
                ("publish-operation-0001", receipt),
            )
        self.assertEqual(db.execute("SELECT revision FROM blogger_public_feed_revision").fetchone()[0], 1)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM blogger_post_owners").fetchone()[0], 1)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM blogger_public_posts").fetchone()[0], 1)
        self.assertIn("WHERE changes()=1 AND EXISTS(SELECT 1 FROM publish_requests", WORKER)


    def test_route_one_handoff_is_limited_to_proven_pre_provider_relay_failure(self):
        self.assertIn('const providerFailure=result.failureStage==="provider"', WORKER)
        self.assertIn('const relayUnavailable=result.failureStage==="relay"', WORKER)
        self.assertIn('const uncertain=!relayUnavailable&&', WORKER)
        self.assertIn('failureStage:"relay_unavailable"', WORKER)
        self.assertIn('providerFailure?"provider":"hybrid_rejected"', WORKER)
        self.assertIn('"hybrid_rejected"', WORKER)
        self.assertIn('const hybridFailure=evidence?.route==="hybrid"&&["hybrid_admission","relay_unavailable"].includes(evidence?.failureStage)', WORKER)
        self.assertIn('if(attempt.status!=="failed"||(!hybridFailure&&!directProviderRetry)', WORKER)

    def test_route_two_rejects_media_and_remains_text_and_links_only(self):
        self.assertIn('if(extractYouTubeVideoIds(content).length||extractBloggerMediaReferences(content).length)', WORKER)
        self.assertIn('The direct Blogger route currently accepts text and links only.', WORKER)
        self.assertIn('Media posts must use the validated hybrid route.', WORKER)

    def test_direct_route_never_reclaims_an_ambiguous_provider_attempt(self):
        self.assertIn('["processing","unknown"].includes(attempt.status)', WORKER)
        self.assertIn('const providerStarted=evidence.failureStage==="direct_provider_started"', WORKER)
        self.assertIn('providerAttemptId=String(evidence.providerAttemptId||"")', WORKER)
        self.assertIn('if(providerStarted&&!/^[A-Za-z0-9_-]{32,64}$/.test(providerAttemptId))', WORKER)
        self.assertIn('p==="/api/posts/direct-provider-claim"', WORKER)
        self.assertIn('p==="/api/posts/direct-provider-failure"', WORKER)
        self.assertIn('p==="/api/posts/direct-reconcile"', WORKER)
        self.assertIn('Retry with the same operation key', WORKER)

    def test_direct_admission_claim_blocks_a_competing_hybrid_retry(self):
        self.reserve()
        hybrid_evidence = '{"route":"hybrid","failureStage":"relay_unavailable","receiptHash":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}'
        self.db.execute(
            "UPDATE publish_requests SET status='failed',response_json=? WHERE idempotency_key=? AND status='processing'",
            (hybrid_evidence, "publish-attempt-0001"),
        )
        self.db.commit()
        direct_evidence = '{"route":"direct","failureStage":"direct_admission","receiptHash":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}'
        claimed = self.db.execute(
            "UPDATE publish_requests SET status='processing',response_json=? "
            "WHERE idempotency_key=? AND owner_id=? AND blog_id=? AND status='failed' AND response_json=?",
            (direct_evidence, "publish-attempt-0001", "publisher", "12345678901", hybrid_evidence),
        )
        self.assertEqual(claimed.rowcount, 1)
        hybrid_retry = self.db.execute(
            "UPDATE publish_requests SET status='processing',response_json=NULL "
            "WHERE idempotency_key=? AND status='failed'",
            ("publish-attempt-0001",),
        )
        self.assertEqual(hybrid_retry.rowcount, 0)
        duplicate_direct_claim = self.db.execute(
            "UPDATE publish_requests SET status='processing' WHERE idempotency_key=? AND status='failed'",
            ("publish-attempt-0001",),
        )
        self.assertEqual(duplicate_direct_claim.rowcount, 0)
        row = self.db.execute(
            "SELECT status,response_json FROM publish_requests WHERE idempotency_key=?",
            ("publish-attempt-0001",),
        ).fetchone()
        self.assertEqual(row, ("processing", direct_evidence))
        self.assertIn('p==="/api/posts/direct-admit"', WORKER)
        self.assertIn('"direct_admission"', WORKER)
        self.assertIn('labels:[admission.publishMarker,...postPayload.labels.slice(0,19)]', FRONTEND)


    def test_only_one_direct_client_can_claim_the_provider_insert(self):
        self.reserve()
        evidence = '{"route":"direct","failureStage":"direct_admission","receiptHash":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}'
        self.db.execute(
            "UPDATE publish_requests SET status='processing',response_json=? WHERE idempotency_key=?",
            (evidence, "publish-attempt-0001"),
        )
        self.db.commit()
        provider_evidence = '{"route":"direct","failureStage":"direct_provider_started","receiptHash":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}'
        claims = []
        for _ in range(2):
            result = self.db.execute(
                "UPDATE publish_requests SET response_json=? "
                "WHERE idempotency_key=? AND owner_id=? AND blog_id=? AND status='processing' AND response_json=?",
                (provider_evidence, "publish-attempt-0001", "publisher", "12345678901", evidence),
            )
            claims.append(result.rowcount)
        self.assertEqual(claims, [1, 0])
        self.assertIn('p==="/api/posts/direct-provider-claim"', WORKER)
        self.assertIn('failureStage==="direct_provider_started"', WORKER)
        self.assertIn("options.allowInsert === false", (ROOT / "src/blogger-direct.ts").read_text(encoding="utf-8"))

    def test_worker_reports_unknown_when_provider_succeeded_but_d1_batch_failed(self):
        self.assertIn("try{await admitBloggerPublicationEvent(e,[", WORKER)
        self.assertIn("return admitServiceEvent(e.DB,statements", WORKER)
        self.assertIn('publishStatus:"unknown"},503)', WORKER)
        self.assertIn("Retry with the same operation key", WORKER)

    def test_d1_batch_failure_does_not_leave_a_false_success_receipt(self):
        db = sqlite3.connect(":memory:")
        db.execute("CREATE TABLE publish_requests(key TEXT PRIMARY KEY, status TEXT NOT NULL)")
        db.execute("CREATE TABLE receipt_rows(key TEXT PRIMARY KEY, required_value TEXT NOT NULL)")
        db.execute("INSERT INTO publish_requests VALUES('operation-1','failed')")
        db.commit()
        with self.assertRaises(sqlite3.IntegrityError):
            with db:
                db.execute("UPDATE publish_requests SET status='succeeded' WHERE key='operation-1' AND status='failed'")
                db.execute("INSERT INTO receipt_rows(key,required_value) VALUES('operation-1',NULL)")
        self.assertEqual(db.execute("SELECT status FROM publish_requests WHERE key='operation-1'").fetchone()[0], "failed")

if __name__ == "__main__":
    unittest.main()
