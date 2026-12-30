import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
STYLE = (ROOT / "src" / "style.css").read_text()
MAIN = (ROOT / "src" / "main.tsx").read_text()


class SocialUiPolishTests(unittest.TestCase):
    def test_post_actions_are_large_balanced_and_responsive(self):
        self.assertIn(".app-shell .post-actions{", STYLE)
        self.assertIn("grid-template-columns:repeat(4,minmax(0,1fr))", STYLE)
        self.assertIn("min-height:48px", STYLE)
        self.assertIn("@media(max-width:760px)", STYLE)
        self.assertIn("grid-template-columns:repeat(2,minmax(0,1fr))", STYLE)

    def test_post_actions_preserve_existing_social_features(self):
        for label in ["Reply", "Like", "Repost", "Bookmark", "Quote", "Report", "Share", "Open post"]:
            self.assertIn(label, MAIN)

    def test_all_feed_action_counters_load_from_persisted_server_totals(self):
        self.assertIn('/api/feed/engagement?postKeys=', MAIN)
        self.assertIn('setReactionState(current=>{const next={...current}', MAIN)
        self.assertIn('setRepostState(current=>{const next={...current}', MAIN)
        self.assertIn('setCommentCountState(current=>{const next={...current}', MAIN)
        self.assertIn('setBookmarkCountState(current=>{const next={...current}', MAIN)
        self.assertIn('setQuoteCountState(current=>{const next={...current}', MAIN)
        self.assertIn('setViewCountState(current=>{const next={...current}', MAIN)
        self.assertIn('engagementMutationRevision.current.get(key)', MAIN)
        for state in ['reactionState[p.url]?.count', 'repostState[p.url]?.count',
                      'commentCountState[p.url]', 'bookmarkCountState[p.url]',
                      'quoteCountState[p.url]']:
            self.assertIn(state, MAIN)

    def test_profile_edit_workflow_remains_connected_to_backend(self):
        self.assertIn('fetch(API_BASE+"/api/profiles/link"', MAIN)
        self.assertIn("profileUsername", MAIN)
        self.assertIn("profileBio", MAIN)
        self.assertIn("profileWebsite", MAIN)
        self.assertIn("profileLocation", MAIN)
        self.assertIn("profileCoverUrl", MAIN)

    def test_profile_layout_and_edit_controls_are_touch_friendly(self):
        self.assertIn(".app-shell .profile-page-head{", STYLE)
        self.assertIn(".app-shell .profile-edit-form", STYLE)
        self.assertIn("min-height:48px", STYLE)

    def test_profile_studio_has_live_preview_and_owned_media_photo_picker(self):
        self.assertIn("profile-live-preview", MAIN)
        self.assertIn("Profile photo", MAIN)
        self.assertIn("profileAvatarUrl", MAIN)
        self.assertIn("/api/media", MAIN)
        self.assertIn("profile-owner-studio", STYLE)
        member_pages = (ROOT / "src" / "member-pages.tsx").read_text()
        self.assertIn("member-profile-social-proof", member_pages)

    def test_communities_and_questions_have_distinct_product_grade_discovery_surfaces(self):
        self.assertIn(".app-shell .community-intro", STYLE)
        self.assertIn(".app-shell .community-directory .community-card", STYLE)
        self.assertIn(".app-shell .community-discussion", STYLE)
        self.assertIn(".app-shell .question-list-item", STYLE)
        self.assertIn(".app-shell .answer-card", STYLE)
        self.assertIn("prefers-reduced-motion:reduce", STYLE)

    def test_home_feed_has_rich_editorial_cards_and_tactile_social_actions(self):
        self.assertIn(".app-shell .feed-toolbar", STYLE)
        self.assertIn(".app-shell .feed-tabs", STYLE)
        self.assertIn(".app-shell .post-card", STYLE)
        self.assertIn(".app-shell .post-image-grid", STYLE)
        self.assertIn(".app-shell .post-actions", STYLE)
        self.assertIn(".app-shell .post-actions .post-more-menu", STYLE)

    def test_marketplace_and_creator_studio_have_rich_responsive_workspaces(self):
        marketplace = (ROOT / "src" / "marketplace.css").read_text()
        monetization = (ROOT / "src" / "monetization.css").read_text()
        self.assertIn(".market-hero", marketplace)
        self.assertIn(".market-grid{grid-template-columns:repeat(3", marketplace)
        self.assertIn(".market-product:hover", marketplace)
        self.assertIn(".monetization-hero", monetization)
        self.assertIn(".monetization-analytics-grid", monetization)
        self.assertIn(".monetization-payment-state", monetization)
        self.assertIn("@media(max-width:760px)", monetization)

    def test_navigation_search_and_notifications_have_consistent_premium_surfaces(self):
        self.assertIn(".app-shell .sidebar-drawer", STYLE)
        self.assertIn(".app-shell .drawer-link.chosen", STYLE)
        self.assertIn(".app-shell .search-page-intro", STYLE)
        self.assertIn(".app-shell .search-result-groups", STYLE)
        self.assertIn(".app-shell .notification-popover", STYLE)
        self.assertIn(".app-shell .mobile-nav", STYLE)

    def test_theme_switch_is_persistent_and_exposed_in_primary_and_drawer_navigation(self):
        self.assertIn('data-theme={theme}', MAIN)
        self.assertIn('testagram:theme', MAIN)
        self.assertIn('setTheme(value=>value==="dark"?"light":"dark")', MAIN)
        self.assertIn('className="theme-toggle"', MAIN)
        self.assertIn("Appearance ·", MAIN)
        self.assertIn('.app-shell[data-theme="dark"]', STYLE)
        self.assertIn("color-scheme:dark", STYLE)

    def test_search_is_a_rich_discovery_control_not_a_plain_input(self):
        self.assertNotIn('className="searchbox"', MAIN)
        self.assertIn('aria-autocomplete="list"', MAIN)
        self.assertIn('aria-controls="testagram-search-suggestions"', MAIN)
        self.assertIn('className="search-quick-topics"', MAIN)
        self.assertIn('className="search-field-wrap"', MAIN)
        self.assertIn('className="search-summary"', MAIN)
        self.assertIn('aria-label="Search all Testagram content"', MAIN)
        self.assertIn('new URLSearchParams({q:query.trim()})', MAIN)
        self.assertIn('API_BASE+"/api/search?"+params.toString()', MAIN)
        self.assertIn('document.querySelector<HTMLInputElement>(".search-field-wrap input")?.focus()', MAIN)
        self.assertIn('window.addEventListener("keydown",onKeyDown)', MAIN)
        self.assertIn(".app-shell .search-field-wrap", STYLE)
        self.assertIn(".app-shell .search-quick-topics", STYLE)

    def test_feed_ranking_explanations_are_visible_and_accessible(self):
        social_skin = (ROOT / "src" / "x-social-refresh.css").read_text()
        self.assertIn(".app-shell .post-byline .feed-reason{", social_skin)
        self.assertIn("display:block", social_skin)
        self.assertIn(".app-shell .post-byline .feed-reason summary", social_skin)
        self.assertIn("focus-visible", social_skin)

    def test_global_layout_guards_prevent_common_horizontal_overflow(self):
        self.assertIn("overflow-x:clip", STYLE)
        self.assertIn("max-width:100%", STYLE)
        self.assertIn("overflow-wrap:anywhere", STYLE)


if __name__ == "__main__":
    unittest.main()
