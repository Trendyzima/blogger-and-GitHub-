import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker/migrations/20261224_bounded_comment_reply_depth.sql"


class BoundedCommentReplyDepthTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executemany(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            [
                ("depth-owner", "depth-owner-sub", "owner@depth.test", 1, "Depth Owner"),
                ("depth-user", "depth-user-sub", "user@depth.test", 1, "Depth User"),
            ],
        )
        self.db.execute(
            "INSERT INTO social_comments(id,user_id,post_key,body) VALUES(?,?,?,?)",
            ("depth-root", "depth-owner", "https://example.test/post", "Root"),
        )

    def tearDown(self):
        self.db.close()

    def add_reply(self, reply_id, parent_reply_id=None):
        self.db.execute(
            "INSERT INTO social_comment_replies(id,parent_comment_id,parent_reply_id,user_id,body) VALUES(?,?,?,?,?)",
            (reply_id, "depth-root", parent_reply_id, "depth-user", reply_id),
        )

    def test_depth_eight_is_allowed_but_nine_is_rejected(self):
        parent = None
        for level in range(1, 9):
            reply_id = f"depth-{level}"
            self.add_reply(reply_id, parent)
            parent = reply_id
        with self.assertRaisesRegex(sqlite3.IntegrityError, "maximum depth of 8"):
            self.add_reply("depth-9", parent)

    def test_reparenting_cannot_move_reply_beyond_depth_eight(self):
        parent = None
        for level in range(1, 9):
            reply_id = f"branch-a-{level}"
            self.add_reply(reply_id, parent)
            parent = reply_id
        self.add_reply("branch-b-root")
        self.add_reply("movable", "branch-b-root")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "maximum depth of 8"):
            self.db.execute(
                "UPDATE social_comment_replies SET parent_reply_id=? WHERE id=?",
                (parent, "movable"),
            )

    def test_hidden_ancestor_still_counts_toward_depth_limit(self):
        parent = None
        for level in range(1, 9):
            reply_id = f"hidden-depth-{level}"
            self.add_reply(reply_id, parent)
            parent = reply_id
        self.db.execute(
            "UPDATE social_comment_replies SET status='hidden' WHERE id=?",
            ("hidden-depth-4",),
        )
        with self.assertRaisesRegex(sqlite3.IntegrityError, "maximum depth of 8"):
            self.add_reply("hidden-depth-9", parent)

    def test_worker_enforces_depth_before_persisting(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        self.assertIn('if((ancestors.results||[]).length>=8)', worker)
        self.assertIn('code:"REPLY_DEPTH_LIMIT"', worker)
        self.assertNotIn("WHERE p.status='visible') SELECT user_id FROM ancestors", worker)

    def test_forward_cursor_uses_after_semantics_and_rejects_partial_pair(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        self.assertIn('get("afterCreatedAt")||u.searchParams.get("beforeCreatedAt")', worker)
        self.assertIn('get("afterId")||u.searchParams.get("beforeId")', worker)
        self.assertIn("if(hasCursor&&(!afterCreatedAt||!afterId))", worker)
        self.assertIn("r.created_at>? OR (r.created_at=? AND r.id>?)", worker)


if __name__ == "__main__":
    unittest.main()
