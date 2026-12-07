import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CommunitySubmissionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schema = (ROOT / "worker/schema.sql").read_text(encoding="utf-8")
        cls.worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        cls.frontend = (ROOT / "src/main.tsx").read_text(encoding="utf-8")

    def database(self):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(self.schema)
        db.executemany(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            [
                ("owner", "sub-owner", "owner@example.test", 1, "Owner"),
                ("member", "sub-member", "member@example.test", 1, "Member"),
                ("outsider", "sub-outsider", "outsider@example.test", 1, "Outsider"),
            ],
        )
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug,privacy) VALUES('c','owner','Community','community','public')"
        )
        db.executemany(
            "INSERT INTO community_members(community_id,user_id,role) VALUES('c',? ,?)",
            [("owner", "owner"), ("member", "member")],
        )
        return db

    def test_submission_schema_is_idempotent_and_indexed(self):
        db = self.database()
        db.executescript(self.schema)
        tables = {
            row[0]
            for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")
        }
        self.assertIn("community_submissions", tables)
        indexes = {
            row[0]
            for row in db.execute("SELECT name FROM sqlite_master WHERE type='index'")
        }
        self.assertIn("idx_community_submissions_queue", indexes)
        self.assertIn("idx_community_submissions_author", indexes)

    def test_post_submission_is_not_public_until_approved(self):
        db = self.database()
        db.execute(
            """INSERT INTO community_submissions
               (id,community_id,user_id,content_type,body)
               VALUES('s1','c','member','post','A useful community discussion')"""
        )
        self.assertEqual(
            db.execute("SELECT COUNT(*) FROM community_posts").fetchone()[0], 0
        )
        db.execute(
            """UPDATE community_submissions
               SET status='approved',reviewed_by='owner',
                   published_post_id='p1'
               WHERE id='s1' AND status='pending'"""
        )
        db.execute(
            """INSERT INTO community_posts(id,community_id,user_id,body)
               SELECT 'p1',community_id,user_id,body
               FROM community_submissions
               WHERE id='s1' AND status='approved'
                 AND published_post_id='p1'"""
        )
        db.execute(
            """INSERT INTO community_post_states(post_id,status)
               SELECT 'p1','visible'
               WHERE EXISTS(SELECT 1 FROM community_posts WHERE id='p1')"""
        )
        self.assertEqual(
            db.execute("SELECT status,published_post_id FROM community_submissions WHERE id='s1'").fetchone(),
            ("approved", "p1"),
        )
        self.assertEqual(
            db.execute("SELECT body FROM community_posts WHERE id='p1'").fetchone()[0],
            "A useful community discussion",
        )

    def test_question_submission_publishes_only_into_its_community(self):
        db = self.database()
        db.execute(
            """INSERT INTO community_submissions
               (id,community_id,user_id,content_type,title,body,topics)
               VALUES('s2','c','member','question','How can we build this well?','Please share practical steps.','Engineering')"""
        )
        db.execute(
            """UPDATE community_submissions
               SET status='approved',reviewed_by='owner',
                   published_question_id='q1'
               WHERE id='s2' AND status='pending'"""
        )
        db.execute(
            """INSERT INTO questions(id,user_id,title,body,topics)
               SELECT 'q1',user_id,title,body,topics
               FROM community_submissions
               WHERE id='s2' AND status='approved'
                 AND published_question_id='q1'"""
        )
        db.execute(
            """INSERT INTO community_question_links(community_id,question_id)
               SELECT 'c','q1' WHERE EXISTS(SELECT 1 FROM questions WHERE id='q1')"""
        )
        self.assertEqual(
            db.execute("SELECT community_id FROM community_question_links WHERE question_id='q1'").fetchone()[0],
            "c",
        )
        self.assertEqual(
            db.execute("SELECT COUNT(*) FROM questions WHERE id='q1'").fetchone()[0], 1
        )

    def test_rejected_submission_never_creates_published_content(self):
        db = self.database()
        db.execute(
            """INSERT INTO community_submissions
               (id,community_id,user_id,content_type,body)
               VALUES('s3','c','member','post','Not approved')"""
        )
        db.execute(
            """UPDATE community_submissions
               SET status='rejected',reviewed_by='owner',review_note='Off topic'
               WHERE id='s3' AND status='pending'"""
        )
        self.assertEqual(
            db.execute("SELECT COUNT(*) FROM community_posts").fetchone()[0], 0
        )
        self.assertEqual(
            db.execute("SELECT status,review_note FROM community_submissions WHERE id='s3'").fetchone(),
            ("rejected", "Off topic"),
        )

    def test_worker_and_ui_expose_authenticated_submission_workflow(self):
        for route in (
            'p==="/api/communities/submissions"&&r.method==="GET"',
            'p==="/api/communities/submissions"&&r.method==="POST"',
            "Moderator access required",
            "community_submission_approved",
            "community_submission_rejected",
        ):
            self.assertIn(route, self.worker)
        self.assertIn("Submit content for review", self.frontend)
        self.assertIn("Approve & publish", self.frontend)
        self.assertIn("Decline", self.frontend)


if __name__ == "__main__":
    unittest.main()
