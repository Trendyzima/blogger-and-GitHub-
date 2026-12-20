import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
FRONTEND = (ROOT / "src" / "main.tsx").read_text(encoding="utf-8")
STYLES = (ROOT / "src" / "style.css").read_text(encoding="utf-8")


class SocialConversationUiTests(unittest.TestCase):
    def test_conversation_is_presented_as_a_social_thread_not_a_blog_comment_form(self):
        self.assertIn('className="conversation-modal"', FRONTEND)
        self.assertIn('className="conversation-origin"', FRONTEND)
        self.assertIn('className="conversation-stream"', FRONTEND)
        self.assertIn('className="conversation-post"', FRONTEND)
        self.assertIn('className="conversation-post-rail"', FRONTEND)
        self.assertIn('TESTAGRAM CONVERSATION', FRONTEND)
        self.assertIn('>Conversation</h2>', FRONTEND)
        self.assertNotIn('placeholder="Write a comment…"', FRONTEND)
        self.assertNotIn('>Post comment</button>', FRONTEND)

    def test_reply_composer_is_accessible_compact_and_keyboard_submittable(self):
        self.assertIn('className="conversation-composer"', FRONTEND)
        self.assertIn('aria-label="Reply to this conversation"', FRONTEND)
        self.assertIn('placeholder="Reply to this conversation…"', FRONTEND)
        self.assertIn('e.key==="Enter"', FRONTEND)
        self.assertIn('Ctrl/⌘ + Enter to reply', FRONTEND)
        self.assertIn('>{commentBusy?"Posting…":"Reply"}</button>', FRONTEND)

    def test_existing_recursive_replies_media_and_moderation_are_preserved(self):
        self.assertIn('<ConversationReplyBranch rootCommentId={c.id}', FRONTEND)
        self.assertIn('onRootReplyCountChange={changeRootReplyCount}', FRONTEND)
        self.assertIn('className="text-button" onClick={()=>void reportConversationComment(c.id)}>Report reply</button>', FRONTEND)
        self.assertIn('className="text-button" onClick={()=>void deleteConversationComment(c.id)}>Delete reply</button>', FRONTEND)
        self.assertIn('mediaAssets={mediaAssets}', FRONTEND)

    def test_thread_visuals_support_mobile_dark_mode_and_reduced_motion(self):
        self.assertIn('/* Native social conversation thread */', STYLES)
        self.assertIn('.conversation-post-stem', STYLES)
        self.assertIn('.conversation-composer', STYLES)
        self.assertIn('@media(max-width:640px)', STYLES)
        self.assertIn('.app-shell[data-theme="dark"]', STYLES)
        self.assertIn('prefers-reduced-motion:reduce', STYLES)



    def test_thread_suggests_other_member_content_without_replacing_conversation_context(self):
        self.assertIn('className="conversation-suggestions"', FRONTEND)
        self.assertIn('More from the community', FRONTEND)
        self.assertIn('Posts from members you may find interesting', FRONTEND)
        self.assertIn('posts.filter(post=>post.url!==commentPost.url', FRONTEND)
        self.assertIn('notInterestedIds.includes(post.id)', FRONTEND)
        self.assertIn('mutedUsers.some', FRONTEND)
        self.assertIn('openPostDetail(post)', FRONTEND)
        self.assertIn('.conversation-suggestion-card', STYLES)
        self.assertIn('conversation-suggestion-media', STYLES)

if __name__ == "__main__":
    unittest.main()
