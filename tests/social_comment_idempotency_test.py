import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
WORKER = (ROOT / "worker" / "index.ts").read_text()
MIGRATION = (ROOT / "worker" / "migrations" / "20261231_social_comment_create_idempotency.sql").read_text()


class SocialCommentIdempotencyTests(unittest.TestCase):
    def setUp(self):
        route = WORKER.index('if(p==="/api/comments"&&r.method==="POST")')
        end = WORKER.index('if(p==="/api/comments"&&r.method==="DELETE")', route)
        self.handler = WORKER[route:end]

    def test_key_is_validated_and_scoped_to_authenticated_author(self):
        self.assertIn('r.headers.get("Idempotency-Key")', self.handler)
        self.assertIn('social_comment_create_idempotency WHERE user_id=? AND key_hash=?', self.handler)
        self.assertIn('code:"IDEMPOTENCY_KEY_INVALID"', self.handler)

    def test_request_hash_conflicts_are_rejected(self):
        self.assertIn('request_hash!==requestHash', self.handler)
        self.assertIn('code:"IDEMPOTENCY_CONFLICT"', self.handler)
        self.assertIn('},409)', self.handler)

    def test_comment_and_idempotency_record_are_batched(self):
        self.assertIn('await e.DB.batch([', self.handler)
        self.assertIn('INSERT INTO social_comments', self.handler)
        self.assertIn('INSERT INTO social_comment_create_idempotency', self.handler)

    def test_retry_replays_original_comment_without_repeating_side_effects(self):
        self.assertIn('idempotentReplay:true', self.handler)
        replay = self.handler.index('idempotentReplay:true')
        self.assertNotIn('notifyPostOwner', self.handler[:replay])
        self.assertNotIn('publishLocalReply', self.handler[:replay])

    def test_ledger_is_unique_per_author_and_key(self):
        self.assertIn('PRIMARY KEY(user_id,key_hash)', MIGRATION)
        self.assertIn('UNIQUE(comment_id)', MIGRATION)


if __name__ == "__main__":
    unittest.main()
