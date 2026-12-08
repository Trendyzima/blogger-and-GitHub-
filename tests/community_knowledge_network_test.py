import pathlib
import re
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")
WORKER = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
FRONTEND = (ROOT / "src" / "main.tsx").read_text(encoding="utf-8")
STYLE = (ROOT / "src" / "style.css").read_text(encoding="utf-8")
FEDERATION = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")


class CommunityKnowledgeNetworkTests(unittest.TestCase):
    def test_schema_is_valid_and_creates_knowledge_governance_tables(self):
        db = sqlite3.connect(":memory:")
        db.executescript(SCHEMA)
        names = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertTrue({"answer_revisions", "featured_answers", "community_member_expertise", "community_appeals", "community_role_permissions"}.issubset(names))
        indexes = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        self.assertIn("idx_community_appeals_one_pending", indexes)
        self.assertIn("idx_answer_revisions_answer", indexes)
        self.assertIn("idx_community_role_permissions_role", indexes)

    def test_answer_revision_history_is_immutable(self):
        db = sqlite3.connect(":memory:")
        db.executescript(SCHEMA)
        db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('u1','sub-u1','u1@example.test',1,'User One')")
        db.execute("INSERT INTO questions(id,user_id,title,body) VALUES('q1','u1','A sufficiently detailed question?','Question body')")
        db.execute("INSERT INTO answers(id,question_id,user_id,body) VALUES('a1','q1','u1','An answer with enough detail for the immutable history test.')")
        db.execute("INSERT INTO answer_revisions(id,answer_id,revision_number,body,editor_id) VALUES('r1','a1',1,'First version','u1')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("UPDATE answer_revisions SET body='changed' WHERE id='r1'")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("DELETE FROM answer_revisions WHERE id='r1'")

    def test_discussion_cursor_is_keyset_paginated_and_bounded(self):
        self.assertIn('const rawLimit=Number(u.searchParams.get("limit")||30)', WORKER)
        self.assertIn("Math.min(50", WORKER)
        self.assertIn("r.created_at>? OR (r.created_at=? AND r.id>?)", WORKER)
        self.assertIn("const nextCursor=", WORKER)
        self.assertIn("hasMore,nextCursor", WORKER)
        self.assertIn("loadMoreCommunityReplies", FRONTEND)
        self.assertIn("Load more replies", FRONTEND)
        self.assertIn(".community-thread-load-more", STYLE)

    def test_answer_editing_uses_author_guard_and_optimistic_revision(self):
        self.assertIn('if(p==="/api/answers"&&r.method==="PUT")', WORKER)
        self.assertIn("Only the answer author can edit this answer", WORKER)
        self.assertIn("expectedUpdatedAt", WORKER)
        self.assertIn("NOT EXISTS(SELECT 1 FROM answer_revisions WHERE answer_id=a.id)", WORKER)
        self.assertIn("SELECT ?,a.id,1,a.body,?", WORKER)
        self.assertIn("answer_revisions", WORKER)
        self.assertIn("RichAnswer", FRONTEND)
        self.assertIn("Write with headings", FRONTEND)
        self.assertIn("answer-editor-toolbar", FRONTEND)
        self.assertIn("insertAnswerMarkup", FRONTEND)
        self.assertIn("answerCreateTextareaRef", FRONTEND)
        self.assertIn("answer-composer-meta", FRONTEND)
        self.assertIn('if(p==="/api/answers/revisions"&&r.method==="GET")', WORKER)

    def test_featured_and_related_question_routes_are_present(self):
        self.assertIn('if(p==="/api/answers/feature"', WORKER)
        self.assertIn("Only the question author or staff with feature-answer permission can feature an answer", WORKER)
        self.assertIn('if(p==="/api/questions/related"&&r.method==="GET")', WORKER)
        self.assertIn("featured_answers", WORKER)
        self.assertIn("Featured answer", FRONTEND)
        self.assertIn('selectedQuestion.user_id===accountUser?.id&&<button className="accept-answer-button"', FRONTEND)
        self.assertIn('["owner","admin","moderator"].includes(communityMembers.find(m=>m.user_id===accountUser?.id)?.role||"")', FRONTEND)

    def test_expertise_appeals_and_reputation_are_membership_scoped(self):
        self.assertIn('if(p==="/api/communities/expertise"', WORKER)
        self.assertIn('if(p==="/api/communities/appeals"', WORKER)
        self.assertIn("community_member_expertise", WORKER)
        self.assertIn('"appeal_"+status', WORKER)
        self.assertIn("Only a currently banned member can appeal", WORKER)
        self.assertIn("ORDER BY reputation DESC", WORKER)
        self.assertIn("communityContributors", FRONTEND)
        self.assertIn("Save expertise profile", FRONTEND)
        self.assertIn("/api/communities/contributions?communityId=", FRONTEND)
        self.assertIn("View contribution history", FRONTEND)
        self.assertIn("Community health", FRONTEND)
        self.assertIn("last 7 days", FRONTEND)
        self.assertIn("reputation DESC", WORKER)
        self.assertIn('if(p==="/api/communities/analytics"&&r.method==="GET")', WORKER)
        self.assertIn('if(p==="/api/communities/contributions"&&r.method==="GET")', WORKER)
        self.assertIn("/api/communities/analytics", FRONTEND)
        self.assertIn("Submit appeal", FRONTEND)
        self.assertIn("Overturn ban", FRONTEND)
        self.assertIn("Reply reports", FRONTEND)
        self.assertIn("Hide reply", FRONTEND)
        self.assertIn("Trending questions", FRONTEND)
        self.assertIn("Recommended communities", FRONTEND)
        self.assertIn("knowledge-discovery-feed", FRONTEND)
        self.assertIn("Related questions", FRONTEND)
        self.assertIn("/api/questions/related?questionId=", FRONTEND)

    def test_public_discovery_excludes_private_content_for_non_members(self):
        self.assertIn('if(p==="/api/communities/discovery"&&r.method==="GET")', WORKER)
        self.assertIn("pc.privacy='private'", WORKER)
        self.assertIn("pm.user_id=?", WORKER)
        self.assertIn("c.privacy='public' AND NOT EXISTS", WORKER)
        self.assertIn("ORDER BY CASE WHEN EXISTS(SELECT 1 FROM followed_topics", WORKER)
        self.assertIn("c.privacy='public' AND", WORKER)

    def test_community_reply_reporting_and_moderation_are_connected(self):
        self.assertIn('if(p==="/api/communities/discussion/report"&&r.method==="POST")', WORKER)
        self.assertIn("target_type='community_reply'", WORKER)
        self.assertIn('if(p==="/api/communities/reports"', WORKER)
        self.assertIn("status='open'", WORKER)
        self.assertIn("reply_report_", WORKER)
        self.assertIn("communityReplyReportId", FRONTEND)
        self.assertIn("Send report", FRONTEND)
        self.assertIn("community_discussion_replies SET status='hidden'", WORKER)
        self.assertIn("idx_community_discussion_replies_post", SCHEMA)

    def test_private_community_content_is_not_exported_to_federation(self):
        outbox = FEDERATION[FEDERATION.index('const rows = await env.DB.prepare("SELECT activity_json,published_at FROM federation_local_objects'):]
        self.assertIn("federation_local_objects", outbox)
        self.assertIn("federation_local_replies", outbox)
        self.assertNotIn("community_posts", FEDERATION)
        self.assertIn("o.visibility='public'", FEDERATION)
        self.assertIn("profile.is_private", FEDERATION)

    def test_existing_private_question_guards_remain_in_place(self):
        self.assertIn("communityQuestionVisibleTo(e,b.questionId", WORKER)
        self.assertIn("Membership required to view this community question", WORKER)
        self.assertIn("community_question_links l JOIN communities c ON c.id=l.community_id", WORKER)



    @staticmethod
    def _extract_sql(source, route_marker, statement_marker):
        route_start = source.index(route_marker)
        statement_start = source.index(statement_marker, route_start)
        query_start = source.index('prepare("', statement_start) + len('prepare("')
        query_end = source.index('").bind', query_start)
        return source[query_start:query_end].replace("\\\\", "\\")

    def test_live_discovery_sql_hides_private_questions_and_personalizes_public_communities(self):
        db = sqlite3.connect(":memory:")
        db.executescript(SCHEMA)
        db.executemany(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            [("owner","sub-owner","owner@test.invalid",1,"Owner"),
             ("viewer","sub-viewer","viewer@test.invalid",1,"Viewer"),
             ("member","sub-member","member@test.invalid",1,"Member")]
        )
        db.executemany(
            "INSERT INTO communities(id,owner_id,name,slug,topic,privacy) VALUES(?,?,?,?,?,?)",
            [("public","owner","Public","public","General","public"),
             ("private","owner","Private","private","Science","private"),
             ("joined","owner","Joined","joined","Science","public"),
             ("recommended","owner","Recommended","recommended","Science","public")]
        )
        db.execute("INSERT INTO community_members(community_id,user_id,role) VALUES('private','member','member')")
        db.execute("INSERT INTO community_members(community_id,user_id,role) VALUES('joined','viewer','member')")
        db.executemany(
            "INSERT INTO questions(id,user_id,title,body,topics) VALUES(?,?,?,?,?)",
            [("q-public","owner","Public question","Public body","general"),
             ("q-private","owner","Private question","Private body","science"),
             ("q-mixed","owner","Mixed question","Mixed body","science")]
        )
        db.executemany(
            "INSERT INTO community_question_links(community_id,question_id) VALUES(?,?)",
            [("public","q-public"),("private","q-private"),("private","q-mixed"),("public","q-mixed")]
        )
        db.execute("INSERT INTO followed_topics(user_id,topic_key,topic_name) VALUES('viewer','science','Science')")
        question_sql = self._extract_sql(
            WORKER,
            'if(p==="/api/communities/discovery"&&r.method==="GET")',
            "const questions=await e.DB.prepare("
        )
        outsider = {row[0] for row in db.execute(question_sql, ("","%","%","viewer","viewer")).fetchall()}
        self.assertEqual(outsider, {"q-public"})
        member = {row[0] for row in db.execute(question_sql, ("","%","%","member","member")).fetchall()}
        self.assertEqual(member, {"q-public","q-private","q-mixed"})

        community_sql = self._extract_sql(
            WORKER,
            'if(p==="/api/communities/discovery"&&r.method==="GET")',
            "const communities=await e.DB.prepare("
        )
        recommendations = [row[0] for row in db.execute(community_sql, ("viewer","viewer")).fetchall()]
        self.assertIn("recommended", recommendations)
        self.assertNotIn("private", recommendations)
        self.assertNotIn("joined", recommendations)
        self.assertEqual(recommendations[0], "recommended")

    def test_live_federation_outbox_query_never_serializes_private_community_posts(self):
        db = sqlite3.connect(":memory:")
        db.executescript(SCHEMA)
        db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('u1','sub-u1','u1@test.invalid',1,'User One')")
        db.execute("INSERT INTO communities(id,owner_id,name,slug,privacy) VALUES('private-c','u1','Private','private-c','private')")
        db.execute("INSERT INTO community_posts(id,community_id,user_id,body) VALUES('private-post','private-c','u1','Confidential community text')")
        db.execute("INSERT INTO community_post_states(post_id,status) VALUES('private-post','visible')")
        db.execute("INSERT INTO federation_local_objects(object_id,user_id,post_key,content_html,canonical_url,published_at,activity_json) VALUES(?,?,?,?,?,?,?)", ("obj1","u1","blog-post-1","Public blog post","https://example.test/post","2026-12-07T00:00:00Z",'{"type":"Create","id":"obj1"}'))
        db.execute("INSERT INTO federation_local_replies(id,object_id,user_id,post_key,activity_json) VALUES(?,?,?,?,?)", ("reply1","reply-object1","u1","blog-post-1",'{"type":"Create","id":"reply-object1"}'))

        query = self._extract_sql(FEDERATION, 'const rows = await env.DB.prepare("SELECT activity_json,published_at FROM federation_local_objects', 'const rows = await env.DB.prepare(')
        rows = db.execute(query, ("u1","u1")).fetchall()
        serialized = " ".join(row[0] for row in rows)
        self.assertEqual(len(rows), 2)
        self.assertNotIn("Confidential community text", serialized)
        self.assertIn("obj1", serialized)
        self.assertIn("profile.is_private", FEDERATION)
        self.assertIn("o.visibility='public'", FEDERATION)


    def test_worker_deploy_verifies_community_knowledge_network_tables(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        required = (
            "answers", "answer_votes", "accepted_answers", "community_members",
            "community_posts", "community_join_requests", "community_bans",
            "community_post_states", "community_audit_log", "community_question_links",
            "community_settings", "community_discussion_replies",
            "community_discussion_subscriptions", "community_discussion_reactions",
            "answer_revisions", "community_member_expertise", "community_appeals",
            "featured_answers", "community_submissions", "community_role_permissions",
        )
        match = re.search(r"required_tables=\(\s*(.*?)\s*\)", workflow, re.DOTALL)
        self.assertIsNotNone(match, "Worker deployment must keep its required D1 table array")
        configured = set(match.group(1).split())
        for table in required:
            self.assertIn(table, configured)

    def test_staff_permission_overrides_are_scoped_and_enforced(self):
        db = sqlite3.connect(":memory:")
        db.executescript(SCHEMA)
        db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('owner','sub-owner','owner@example.test',1,'Owner')"
        )
        db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('moderator','sub-mod','mod@example.test',1,'Moderator')"
        )
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug) VALUES('one','owner','One','one')"
        )
        db.execute(
            "INSERT INTO communities(id,owner_id,name,slug) VALUES('two','owner','Two','two')"
        )
        db.executemany(
            "INSERT INTO community_members(community_id,user_id,role) VALUES(?,?,?)",
            [("one", "owner", "owner"), ("one", "moderator", "moderator"),
             ("two", "owner", "owner"), ("two", "moderator", "moderator")],
        )
        db.execute(
            "INSERT INTO community_role_permissions(community_id,role,permission,enabled,updated_by) VALUES('one','moderator','moderate_content',0,'owner')"
        )
        db.execute(
            "INSERT INTO community_role_permissions(community_id,role,permission,enabled,updated_by) VALUES('one','moderator','pin_posts',1,'owner')"
        )
        one = dict(db.execute(
            "SELECT permission,enabled FROM community_role_permissions WHERE community_id='one' AND role='moderator'"
        ).fetchall())
        two = dict(db.execute(
            "SELECT permission,enabled FROM community_role_permissions WHERE community_id='two' AND role='moderator'"
        ).fetchall())
        self.assertEqual(one, {"moderate_content": 0, "pin_posts": 1})
        self.assertEqual(two, {})
        self.assertIn("async function hasCommunityPermission", WORKER)
        self.assertIn('/api/communities/permissions', WORKER)
        self.assertIn('hasCommunityPermission(e,id,me.id,"review_submissions")', WORKER)
        self.assertIn('hasCommunityPermission(e,id,me.id,"moderate_content")', WORKER)
        self.assertIn('hasCommunityPermission(e,b.communityId,me.id,"pin_posts")', WORKER)
        self.assertIn('hasCommunityPermission(e,link.community_id,me.id,"feature_answers")', WORKER)
        self.assertIn("Staff permission controls", FRONTEND)
        self.assertIn("saveCommunityRolePermission", FRONTEND)


if __name__ == "__main__":
    unittest.main()
