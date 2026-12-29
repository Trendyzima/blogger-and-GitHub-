import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CommunityGovernanceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schema = (ROOT / "worker/schema.sql").read_text(encoding="utf-8")
        cls.worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        cls.frontend = (ROOT / "src/main.tsx").read_text(encoding="utf-8")

    def database(self):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(self.schema)
        return db

    def seed_users(self, db):
        db.executemany(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            [
                ("owner", "sub-owner", "owner@example.test", 1, "Owner"),
                ("member", "sub-member", "member@example.test", 1, "Member"),
                ("outsider", "sub-outsider", "outsider@example.test", 1, "Outsider"),
            ],
        )

    def test_community_schema_is_idempotent_and_indexed(self):
        db = self.database()
        db.executescript(self.schema)
        tables = {
            row[0]
            for row in db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        for table in (
            "communities",
            "community_members",
            "community_posts",
            "community_settings",
            "community_join_requests",
            "community_bans",
            "community_post_states",
            "community_audit_log",
            "community_question_links",
            "community_role_permissions",
        ):
            self.assertIn(table, tables)
        indexes = {
            row[0]
            for row in db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertIn("idx_community_members_user", indexes)
        self.assertIn("idx_community_posts_feed", indexes)
        self.assertIn("idx_community_join_requests_queue", indexes)
        self.assertIn("idx_community_audit_log_feed", indexes)
        self.assertIn("idx_community_role_permissions_role", indexes)

    def test_private_community_questions_are_hidden_from_nonmembers(self):
        db = self.database()
        self.seed_users(db)
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug,privacy) VALUES('public','owner','Public','public','public')"
        )
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug,privacy) VALUES('private','owner','Private','private','private')"
        )
        db.execute(
            "INSERT INTO community_members(community_id,user_id,role) VALUES('private','member','member')"
        )
        db.executemany(
            "INSERT INTO questions(id,user_id,title,body) VALUES(?,?,?,?)",
            [
                ("q-public", "owner", "Public question title", ""),
                ("q-private", "owner", "Private question title", ""),
            ],
        )
        db.executemany(
            "INSERT INTO community_question_links(community_id,question_id) VALUES(?,?)",
            [("public", "q-public"), ("private", "q-private")],
        )
        query = """
            SELECT q.id FROM questions q
            WHERE q.status='open'
              AND NOT EXISTS(
                SELECT 1 FROM community_question_links l
                JOIN communities c ON c.id=l.community_id
                WHERE l.question_id=q.id AND c.privacy='private'
                  AND NOT EXISTS(
                    SELECT 1 FROM community_members m
                    WHERE m.community_id=c.id AND m.user_id=?
                  )
              )
            ORDER BY q.created_at DESC
        """
        outsider = {row[0] for row in db.execute(query, ("outsider",))}
        member = {row[0] for row in db.execute(query, ("member",))}
        self.assertEqual(outsider, {"q-public"})
        self.assertEqual(member, {"q-public", "q-private"})
        self.assertIn("c.privacy='private'", self.worker)
        self.assertIn("Membership required to view this community question", self.worker)

    def test_join_requests_are_unique_and_reviewable(self):
        db = self.database()
        self.seed_users(db)
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug,privacy) VALUES('c','owner','Private','private','private')"
        )
        db.execute(
            "INSERT INTO community_join_requests(id,community_id,user_id) VALUES('jr1','c','member')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO community_join_requests(id,community_id,user_id) VALUES('jr2','c','member')"
            )
        db.execute(
            "UPDATE community_join_requests SET status='approved',reviewed_by='owner',reviewed_at=CURRENT_TIMESTAMP WHERE id='jr1'"
        )
        self.assertEqual(
            db.execute("SELECT status,reviewed_by FROM community_join_requests WHERE id='jr1'").fetchone(),
            ("approved", "owner"),
        )
        self.assertIn("community_join_request", self.worker)
        self.assertIn("member_approved", self.worker)
        self.assertIn("member_rejected", self.worker)

    def test_bans_and_moderation_audit_are_persisted(self):
        db = self.database()
        self.seed_users(db)
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug) VALUES('c','owner','Community','community')"
        )
        db.execute(
            "INSERT INTO community_bans(community_id,user_id,actor_id,reason) VALUES('c','outsider','owner','spam')"
        )
        db.execute(
            "INSERT INTO community_audit_log(id,community_id,actor_id,action,target_user_id) VALUES('audit','c','owner','ban_member','outsider')"
        )
        self.assertEqual(
            db.execute("SELECT reason FROM community_bans WHERE community_id='c' AND user_id='outsider'").fetchone()[0],
            "spam",
        )
        self.assertEqual(
            db.execute("SELECT action FROM community_audit_log WHERE id='audit'").fetchone()[0],
            "ban_member",
        )
        self.assertIn('COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url', self.worker)
        self.assertIn('canManage:!!me&&await hasCommunityPermission(e,id,me.id,"manage_members")', self.worker)
        self.assertIn('p==="/api/communities/bans"', self.worker)
        self.assertIn("You cannot moderate another staff member", self.worker)
        self.assertIn('rateLimited(r,e,"write:community-moderation",24,60,me.id)', self.worker)
        self.assertIn("A clear moderation reason of at least 8 characters is required.", self.worker)
        self.assertIn('const requiresReason=["remove_member","ban_member","remove_post"].includes(action)', self.frontend)
        self.assertIn('window.prompt("Record the moderation reason (at least 8 characters):")', self.frontend)

        self.assertIn("moderation_reason", self.worker)
        self.assertIn("setCommunities(v=>v.map(c=>c.id===communityId?{...c,members:members.length}:c))", self.frontend)
        self.assertIn('cache:"no-store"', self.frontend)
        self.assertIn("LEFT JOIN creator_journal_balances b ON b.journal_id=j.id AND b.debit_total_minor=b.credit_total_minor AND b.line_count>=2", self.worker)
        self.assertIn("CASE WHEN b.journal_id IS NULL THEN 0 ELSE 1 END AS ledger_posted", self.worker)


    def test_community_controls_and_private_access_guards_are_present(self):
        for route in (
            'p==="/api/communities/manage"',
            'p==="/api/communities/join-requests"',
            'p==="/api/communities/moderate"',
            'p==="/api/communities/questions"',
            'p==="/api/communities/posts"',
        ):
            self.assertIn(route, self.worker)
        self.assertIn('c.privacy==="private"&&!member', self.worker)
        self.assertIn("allow_questions", self.worker)
        self.assertIn("allow_member_posts", self.worker)
        self.assertIn("async function communityQuestionVisibleTo", self.worker)
        self.assertIn("cp.id=?", self.worker)
        self.assertIn("ac.id=?", self.worker)
        self.assertIn("await communityQuestionVisibleTo(e,b.questionId,q.user_id)", self.worker)
        self.assertIn("setCommunityAudit([]);setQuestions([])", self.frontend)
        self.assertIn("setCommunityPosts([]);setCommunityMembers([])", self.frontend)
        self.assertIn("if(live)setCommunityPosts(d.posts||[])", self.frontend)
        self.assertIn('if(!joining&&c.privacy==="private"){setCommunityPosts([])', self.frontend)
        self.assertIn("Recent community activity", self.frontend)
        for control in (
            "Create a community",
            "Manage community",
            "Questions & answers",
            "Community guidelines",
            "Join requests",
            "Banned members",
            "Ask question",
            "My communities",
        ):
            self.assertIn(control, self.frontend)

    def test_ownership_transfer_and_admin_roles_are_owner_controlled(self):
        db = self.database()
        self.seed_users(db)
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug) VALUES('c','owner','Community','community')"
        )
        db.executemany(
            "INSERT INTO community_members(community_id,user_id,role) VALUES(?,?,?)",
            [("c", "owner", "owner"), ("c", "member", "member")],
        )
        claim = db.execute(
            "UPDATE communities SET owner_id='member' WHERE id='c' AND owner_id='owner'"
        )
        self.assertEqual(claim.rowcount, 1)
        stale_claim = db.execute(
            "UPDATE communities SET owner_id='outsider' WHERE id='c' AND owner_id='owner'"
        )
        self.assertEqual(stale_claim.rowcount, 0)
        db.execute(
            "UPDATE community_members SET role='admin' WHERE community_id='c' AND user_id='owner'"
        )
        db.execute(
            "UPDATE community_members SET role='owner' WHERE community_id='c' AND user_id='member'"
        )
        self.assertEqual(
            db.execute("SELECT owner_id FROM communities WHERE id='c'").fetchone()[0],
            "member",
        )
        self.assertEqual(
            db.execute(
                "SELECT role FROM community_members WHERE community_id='c' AND user_id='owner'"
            ).fetchone()[0],
            "admin",
        )
        self.assertEqual(
            db.execute(
                "SELECT role FROM community_members WHERE community_id='c' AND user_id='member'"
            ).fetchone()[0],
            "owner",
        )
        self.assertIn('p==="/api/communities/transfer"', self.worker)
        self.assertIn("transfer[0]?.meta?.changes", self.worker)
        self.assertIn('"promote_admin","demote_admin"', self.worker)
        self.assertIn("Only the owner can change community staff roles", self.worker)
        self.assertIn("Transfer ownership", self.frontend)
        self.assertIn('moderateCommunity("promote_admin"', self.frontend)
        self.assertIn('moderateCommunity("demote_admin"', self.frontend)

    def test_private_communities_are_discoverable_but_requests_are_not_membership(self):
        db = self.database()
        self.seed_users(db)
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug,privacy) VALUES('public','owner','Public','public','public')"
        )
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug,privacy) VALUES('private','owner','Private','private','private')"
        )
        db.execute(
            "INSERT INTO community_members(community_id,user_id,role) VALUES('private','owner','owner')"
        )
        db.execute(
            "INSERT INTO community_join_requests(id,community_id,user_id) VALUES('request','private','outsider')"
        )
        query = """
            SELECT c.id,c.privacy,
              CASE WHEN ? IS NOT NULL AND EXISTS(
                SELECT 1 FROM community_members m
                WHERE m.community_id=c.id AND m.user_id=?
              ) THEN 1 ELSE 0 END AS is_member,
              CASE WHEN ? IS NOT NULL AND c.owner_id=? THEN 1 ELSE 0 END AS is_owner,
              CASE WHEN ? IS NOT NULL AND EXISTS(
                SELECT 1 FROM community_join_requests j
                WHERE j.community_id=c.id AND j.user_id=? AND j.status='pending'
              ) THEN 1 ELSE 0 END AS is_requested
            FROM communities c
            WHERE c.status='active'
              AND ((c.privacy='public' AND ?=0)
                OR (c.privacy='private' AND ?=0)
                OR (? IS NOT NULL AND (
                  c.owner_id=? OR EXISTS(
                    SELECT 1 FROM community_members m
                    WHERE m.community_id=c.id AND m.user_id=?
                  )
                )))
            ORDER BY c.id
        """
        rows = {
            row[0]: row[1:]
            for row in db.execute(
                query,
                ("outsider", "outsider", "outsider", "outsider",
                 "outsider", "outsider", 0, 0, "outsider", "outsider", "outsider"),
            )
        }
        self.assertIn("public", rows)
        self.assertIn("private", rows)
        self.assertEqual(rows["private"], ("private", 0, 0, 1))
        self.assertIn("is_requested", self.worker)
        self.assertIn("alreadyRequested", self.worker)


    def test_staff_permission_overrides_are_scoped_and_enforced(self):
        db = self.database()
        self.seed_users(db)
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug) VALUES('c1','owner','One','one')"
        )
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug) VALUES('c2','owner','Two','two')"
        )
        db.executemany(
            "INSERT INTO community_members(community_id,user_id,role) VALUES(?,?,?)",
            [("c1", "owner", "owner"), ("c1", "member", "moderator"),
             ("c2", "owner", "owner"), ("c2", "member", "moderator")],
        )
        db.execute(
            "INSERT INTO community_role_permissions(community_id,role,permission,enabled,updated_by) VALUES('c1','moderator','moderate_content',0,'owner')"
        )
        db.execute(
            "INSERT INTO community_role_permissions(community_id,role,permission,enabled,updated_by) VALUES('c1','moderator','pin_posts',1,'owner')"
        )
        c1 = dict(
            db.execute(
                "SELECT permission,enabled FROM community_role_permissions WHERE community_id='c1' AND role='moderator'"
            ).fetchall()
        )
        c2 = dict(
            db.execute(
                "SELECT permission,enabled FROM community_role_permissions WHERE community_id='c2' AND role='moderator'"
            ).fetchall()
        )
        self.assertEqual(c1, {"moderate_content": 0, "pin_posts": 1})
        self.assertEqual(c2, {})
        self.assertIn("async function hasCommunityPermission", self.worker)
        self.assertIn('/api/communities/permissions', self.worker)
        self.assertIn('hasCommunityPermission(e,id,me.id,"review_submissions")', self.worker)
        self.assertIn('hasCommunityPermission(e,id,me.id,"moderate_content")', self.worker)
        self.assertIn('hasCommunityPermission(e,b.communityId,me.id,"pin_posts")', self.worker)
        self.assertIn('hasCommunityPermission(e,link.community_id,me.id,"feature_answers")', self.worker)
        self.assertIn("community-role-permissions", self.frontend)
        self.assertIn("saveCommunityRolePermission", self.frontend)


if __name__ == "__main__":
    unittest.main()
