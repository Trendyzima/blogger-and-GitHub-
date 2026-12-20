import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
FRONTEND = (ROOT / "src" / "main.tsx").read_text(encoding="utf-8")
STYLES = (ROOT / "src" / "style.css").read_text(encoding="utf-8")
PRODUCT_EXPERIENCE = (ROOT / "src" / "product-experience.tsx").read_text(encoding="utf-8")
PRODUCT_STYLES = (ROOT / "src" / "product-experience.css").read_text(encoding="utf-8")


class SocialConversationUiTests(unittest.TestCase):
    def test_conversation_is_presented_as_a_social_thread_not_a_blog_comment_form(self):
        self.assertIn('conversation-modal', FRONTEND)
        self.assertIn('className="conversation-origin"', FRONTEND)
        self.assertIn('className="conversation-stream"', FRONTEND)
        self.assertIn('className="conversation-post"', FRONTEND)
        self.assertIn('className="conversation-post-rail"', FRONTEND)
        self.assertIn('TESTAGRAM CONVERSATION', FRONTEND)
        self.assertIn('>Conversation</h2>', FRONTEND)
        self.assertNotIn('placeholder="Write a comment…"', FRONTEND)
        self.assertNotIn('>Post comment</button>', FRONTEND)

    def test_reply_composer_is_accessible_compact_and_keyboard_submittable(self):
        self.assertIn('conversation-composer', FRONTEND)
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


    def test_inline_post_thread_is_social_first_and_recommends_member_content(self):
        self.assertIn('className="post-detail-conversation" aria-label="Conversation"', PRODUCT_EXPERIENCE)
        self.assertIn('>Conversation</h2>', PRODUCT_EXPERIENCE)
        self.assertIn('placeholder="Reply to this conversation…"', PRODUCT_EXPERIENCE)
        self.assertIn('className="post-detail-comment-rail"', PRODUCT_EXPERIENCE)
        self.assertIn('post-detail-source-badge', PRODUCT_EXPERIENCE)
        self.assertIn('className="post-detail-suggestions"', PRODUCT_EXPERIENCE)
        self.assertIn('suggestedPosts.filter((candidate:any)=>candidate.url!==post.url', PRODUCT_EXPERIENCE)
        self.assertIn('notInterestedIds.includes(candidate.id)', PRODUCT_EXPERIENCE)
        self.assertIn('mutedAuthors.includes(candidate.authorUrl)', PRODUCT_EXPERIENCE)
        self.assertIn('onOpenPostByKey(suggestion.url)', PRODUCT_EXPERIENCE)
        self.assertIn('.post-detail-comment-stem', PRODUCT_STYLES)
        self.assertIn('.post-detail-suggestion', PRODUCT_STYLES)


    def test_thread_recommendations_support_feedback_and_inferred_topics(self):
        self.assertIn('onNotInterested', PRODUCT_EXPERIENCE)
        self.assertIn('post-detail-suggestion-feedback', PRODUCT_EXPERIENCE)
        self.assertIn('discoveryTopics=React.useMemo', PRODUCT_EXPERIENCE)
        self.assertIn('engagedTopics', PRODUCT_EXPERIENCE)
        self.assertIn('readAuthors', PRODUCT_EXPERIENCE)
        self.assertIn('/api/feed-learning', FRONTEND)

    def test_thread_discovers_related_communities_and_member_spaces(self):
        self.assertIn('post-detail-spaces', PRODUCT_EXPERIENCE)
        self.assertIn('Communities &amp; groups', PRODUCT_EXPERIENCE)
        self.assertIn('/api/search?q=', PRODUCT_EXPERIENCE)
        self.assertIn('result.communities', PRODUCT_EXPERIENCE)
        self.assertIn('result.pages', PRODUCT_EXPERIENCE)
        self.assertIn('onOpenCommunity', PRODUCT_EXPERIENCE)
        self.assertIn('onOpenSpaceSearch', PRODUCT_EXPERIENCE)
        self.assertIn('.post-detail-space-list', PRODUCT_STYLES)
        self.assertIn('.post-detail-space-cta', PRODUCT_STYLES)


if __name__ == "__main__":
    unittest.main()
