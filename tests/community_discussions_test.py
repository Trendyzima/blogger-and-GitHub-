import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = (ROOT / "worker" / "schema.sql").read_text()
WORKER = (ROOT / "worker" / "index.ts").read_text()
FRONTEND = (ROOT / "src" / "main.tsx").read_text()
STYLE = (ROOT / "src" / "style.css").read_text()


class CommunityDiscussionTests(unittest.TestCase):
    def test_reply_schema_supports_bounded_nested_threads_and_indexes(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS community_discussion_replies", SCHEMA)
        self.assertIn("parent_reply_id TEXT REFERENCES community_discussion_replies(id)", SCHEMA)
        self.assertIn("CHECK(depth BETWEEN 0 AND 3)", SCHEMA)
        self.assertIn("idx_community_discussion_replies_post", SCHEMA)
        self.assertIn("idx_community_discussion_replies_parent", SCHEMA)

    def test_subscriptions_and_reactions_are_unique_and_indexed(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS community_discussion_subscriptions", SCHEMA)
        self.assertIn("PRIMARY KEY(post_id,user_id)", SCHEMA)
        self.assertIn("CREATE TABLE IF NOT EXISTS community_discussion_reactions", SCHEMA)
        self.assertIn("idx_community_discussion_reactions_post_user", SCHEMA)
        self.assertIn("idx_community_discussion_reactions_reply_user", SCHEMA)

    def test_private_membership_is_checked_for_discussion_reads_and_writes(self):
        self.assertIn('if(p==="/api/communities/discussion"&&r.method==="GET")', WORKER)
        self.assertIn('if(post.privacy==="private"&&!member)return json({error:"Membership required"},403)', WORKER)
        self.assertIn('if(!member)return json({error:"Join this community before replying"},403)', WORKER)
        self.assertIn('if(!member)return json({error:"Join this community to subscribe"},403)', WORKER)
        self.assertIn('if(!member)return json({error:"Join this community to react"},403)', WORKER)

    def test_replies_enforce_length_depth_and_bans(self):
        self.assertIn("body.length>3000", WORKER)
        self.assertIn("if(depth>3)", WORKER)
        self.assertIn("community_bans WHERE community_id=? AND user_id=?", WORKER)
        self.assertIn('post.status!=="visible"', WORKER)

    def test_reply_notifications_reach_subscribers_and_parent_author(self):
        self.assertIn("community_discussion_subscriptions WHERE post_id=?", WORKER)
        self.assertIn('notifyUser(e,target.id,me.id,"community_reply",id)', WORKER)
        self.assertIn("FROM user_blocks b WHERE (b.blocker_id=u.id AND b.blocked_id=?)", WORKER)
        self.assertIn("SELECT user_id FROM community_discussion_replies WHERE id=? AND post_id=?", WORKER)
        self.assertIn("WHEN n.kind='community_reply' THEN", WORKER)
        self.assertIn("counts:counts.results||[]", WORKER)

    def test_frontend_exposes_reply_subscription_and_helpful_reaction_controls(self):
        self.assertIn("/api/communities/discussion/replies", FRONTEND)
        self.assertIn("/api/communities/discussion/subscribe", FRONTEND)
        self.assertIn("/api/communities/discussion/react", FRONTEND)
        self.assertIn("Follow discussion", FRONTEND)
        self.assertIn("Helpful ·", FRONTEND)
        self.assertIn("community-thread-compose", FRONTEND)

    def test_community_posts_attach_only_owned_verified_media_assets(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS community_post_media", SCHEMA)
        self.assertIn("REFERENCES media_assets(id) ON DELETE CASCADE", SCHEMA)
        self.assertIn("mediaAssetIds?:string[]", WORKER)
        self.assertIn("storage_provider='blogger'", WORKER)
        self.assertIn("publishStatements", WORKER)
        self.assertIn("await e.DB.batch(publishStatements)", WORKER)
        self.assertIn("Choose up to four valid media assets", WORKER)
        self.assertIn("media_json", WORKER)
        self.assertIn("communitySelectedMediaIds", FRONTEND)
        self.assertIn("Your media library", FRONTEND)
        self.assertIn("community-post-gallery", FRONTEND)
        self.assertIn("video/x-blogger-embed", FRONTEND)
        self.assertIn("SELECT id,privacy FROM communities WHERE id=? AND status='active'", WORKER)
        self.assertIn('if(c.privacy==="private"&&mediaAssetIds.length)', WORKER)
        self.assertIn("Public Blogger media cannot be attached to private community discussions", WORKER)
        self.assertIn('mediaUnavailable:mediaUnavailable?true:undefined', WORKER)
        self.assertIn('media:mediaUnavailable?[]:parsed', WORKER)
        self.assertIn("mediaUnavailable:true", WORKER)
        self.assertIn("mediaUnavailable", WORKER)
        self.assertIn("p.mediaUnavailable", FRONTEND)
        membership_guard = 'if(!member)return json({error:"Join this community before posting"},403)'
        private_media_guard = 'if(c.privacy==="private"&&mediaAssetIds.length)'
        self.assertLess(WORKER.index(membership_guard), WORKER.index(private_media_guard))

    def test_private_responses_are_not_cacheable_and_thread_ui_is_responsive(self):
        self.assertIn('"cache-control":"no-store"', WORKER)
        self.assertIn(".community-thread", STYLE)
        self.assertIn("@media(max-width:600px){.community-thread", STYLE)


if __name__ == "__main__":
    unittest.main()
