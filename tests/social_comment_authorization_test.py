import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
WORKER = (ROOT / "worker" / "index.ts").read_text()
FRONTEND = (ROOT / "src" / "main.tsx").read_text()


class SocialCommentAuthorizationTests(unittest.TestCase):
    def test_delete_requires_an_authenticated_session(self):
        route = WORKER.index('if(p==="/api/comments"&&r.method==="DELETE")')
        handler = WORKER[route:route + 1200]
        self.assertIn('const me=await current(r,e);if(!me)return json({error:"Sign in required"},401)', handler)

    def test_delete_lookup_is_scoped_to_the_authenticated_author(self):
        route = WORKER.index('if(p==="/api/comments"&&r.method==="DELETE")')
        handler = WORKER[route:route + 1200]
        self.assertIn('SELECT id FROM social_comments WHERE id=? AND user_id=?', handler)
        self.assertIn('.bind(b.commentId,me.id)', handler)
        self.assertIn('Comment not found or not owned by you', handler)

    def test_delete_statement_repeats_the_ownership_predicate(self):
        route = WORKER.index('if(p==="/api/comments"&&r.method==="DELETE")')
        handler = WORKER[route:route + 1200]
        self.assertIn('DELETE FROM social_comments WHERE id=? AND user_id=?', handler)
        self.assertIn('.bind(b.commentId,me.id)', handler)

    def test_frontend_only_offers_local_reply_deletion_to_its_author(self):
        self.assertIn('c.source!=="federation"&&c.user_id===accountUser?.id', FRONTEND)
        self.assertIn('onClick={()=>void deleteConversationComment(c.id)}>Delete reply</button>', FRONTEND)

    def test_federated_replies_are_reportable_not_deleted_as_local_rows(self):
        self.assertIn('c.source==="federation"&&<button type="button" className="text-button" onClick={()=>void reportConversationComment(c.id)}>Report reply</button>', FRONTEND)
        route = WORKER.index('if(p==="/api/comments"&&r.method==="DELETE")')
        handler = WORKER[route:route + 1200]
        self.assertIn('deleteLocalReply(e,me.id,b.commentId)', handler)


if __name__ == "__main__":
    unittest.main()
