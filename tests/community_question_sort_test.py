import pathlib
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
class CommunityQuestionSortTests(unittest.TestCase):
    def test_community_question_sort_is_whitelisted_and_bounded(self):
        worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        self.assertIn('const sort=u.searchParams.get("sort")||"popular"', worker)
        self.assertIn('newest:"q.created_at DESC"', worker)
        self.assertIn('unanswered:"answers ASC,q.created_at DESC"', worker)
        self.assertIn('votes:"upvotes DESC,answers DESC,q.created_at DESC"', worker)
        self.assertIn('||"answers DESC,q.created_at DESC"', worker)
        self.assertIn('LIMIT 100', worker)
    def test_community_ui_exposes_all_supported_sort_modes(self):
        app = (ROOT / "src" / "main.tsx").read_text(encoding="utf-8")
        for label in ("Most answers", "Newest", "Unanswered first", "Most upvoted answers"):
            self.assertIn(label, app)
        self.assertIn("communityQuestionSort", app)
if __name__ == "__main__":
    unittest.main()
