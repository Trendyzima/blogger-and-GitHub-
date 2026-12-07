import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CommunityRoleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schema = (ROOT / "worker/schema.sql").read_text(encoding="utf-8")
        cls.worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        cls.frontend = (ROOT / "src/main.tsx").read_text(encoding="utf-8")

    def test_contributor_role_can_be_promoted_and_demoted(self):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(self.schema)
        db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("owner", "sub-owner", "owner@example.test", 1, "Owner"),
        )
        db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("member", "sub-member", "member@example.test", 1, "Member"),
        )
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug) VALUES('c','owner','Community','community')"
        )
        db.execute(
            "INSERT INTO community_members(community_id,user_id,role) VALUES('c','member','member')"
        )
        db.execute(
            "UPDATE community_members SET role='contributor' WHERE community_id='c' AND user_id='member' AND role='member'"
        )
        self.assertEqual(
            db.execute("SELECT role FROM community_members WHERE community_id='c' AND user_id='member'").fetchone()[0],
            "contributor",
        )
        db.execute(
            "UPDATE community_members SET role='member' WHERE community_id='c' AND user_id='member' AND role='contributor'"
        )
        self.assertEqual(
            db.execute("SELECT role FROM community_members WHERE community_id='c' AND user_id='member'").fetchone()[0],
            "member",
        )

    def test_worker_enforces_contributor_permissions(self):
        for contract in (
            '"promote_contributor"',
            '"demote_contributor"',
            '"promote_admin"',
            '"demote_admin"',
            "Only ordinary members can be promoted to contributor",
            "This member is not a contributor",
            "const canPublishDirectly=",
            'actor?.role==="contributor"',
            "Only contributors of a community hosting this question can answer it",
            "Become a community contributor or submit this discussion for moderator review",
        ):
            self.assertIn(contract, self.worker)
        self.assertIn('moderateCommunity("promote_contributor"', self.frontend)
        self.assertIn('moderateCommunity("demote_contributor"', self.frontend)
        self.assertIn('role==="contributor" && communities.find(c=>c.id===activeCommunity)?.allow_member_posts!==0', self.frontend)


if __name__ == "__main__":
    unittest.main()
