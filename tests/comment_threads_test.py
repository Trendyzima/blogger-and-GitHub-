import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

class CommentThreadsSchemaTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))
        self.db.executemany("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)", [
            ("thread-owner", "thread-owner-sub", "owner@threads.testagram.site", 1, "Thread Owner"),
            ("thread-replier", "thread-replier-sub", "replier@threads.testagram.site", 1, "Thread Replier"),
        ])
        self.db.execute("INSERT INTO social_comments(id,user_id,post_key,body) VALUES(?,?,?,?)", ("root-comment", "thread-owner", "https://testagram.site/post", "Root comment"))

    def tearDown(self):
        self.db.close()

    def test_thread_replies_are_ordered_and_cascade_with_root_comment(self):
        self.db.executemany("INSERT INTO social_comment_replies(id,parent_comment_id,user_id,body) VALUES(?,?,?,?)", [
            ("reply-1", "root-comment", "thread-replier", "First reply"),
            ("reply-2", "root-comment", "thread-owner", "Second reply"),
        ])
        self.assertEqual(self.db.execute("SELECT body FROM social_comment_replies WHERE parent_comment_id=? ORDER BY created_at,id", ("root-comment",)).fetchall(), [("First reply",), ("Second reply",)])
        self.db.execute("DELETE FROM social_comments WHERE id=?", ("root-comment",))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM social_comment_replies").fetchone()[0], 0)

    def test_worker_requires_auth_and_checks_parent_comment(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        self.assertIn('if(p==="/api/comment-replies"&&r.method==="GET")', worker)
        self.assertIn('if(p==="/api/comment-replies"&&r.method==="POST")', worker)
        self.assertIn('Sign in required', worker)
        self.assertIn('This conversation is unavailable', worker)

if __name__ == "__main__":
    unittest.main()
