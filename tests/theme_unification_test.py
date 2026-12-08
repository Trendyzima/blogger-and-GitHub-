from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]

class UnifiedThemeRegressionTest(unittest.TestCase):
    def test_theme_layer_loads_after_legacy_feature_styles(self):
        source = (ROOT / "src/main.tsx").read_text()
        imports = [
            'import "./style.css";',
            'import "./x-social-experience.css";',
            'import "./content-mosaic.css";',
            'import "./theme-unification.css";',
        ]
        positions = [source.index(item) for item in imports]
        self.assertEqual(positions, sorted(positions))

    def test_dark_theme_neutralizes_mobile_white_feed_surfaces(self):
        css = (ROOT / "src/theme-unification.css").read_text()
        self.assertIn('.app-shell[data-theme="dark"] .main-feed', css)
        self.assertIn("background: transparent !important", css)
        self.assertIn('.app-shell[data-theme="dark"] .topbar', css)

    def test_dark_theme_covers_shared_and_feature_surfaces(self):
        css = (ROOT / "src/theme-unification.css").read_text()
        for selector in (
            ".stories-panel", ".composer", ".post-card", ".community-card",
            ".question-card", ".answer-card", ".federated-post-card",
            ".notification-popover", ".mobile-nav",
        ):
            self.assertIn(selector, css)

    def test_dark_theme_uses_shared_tokens_for_text_and_surfaces(self):
        css = (ROOT / "src/theme-unification.css").read_text()
        self.assertIn("--tg-ink: var(--tg-text)", css)
        self.assertNotIn("--tg-line: var(--tg-line)", css)
        self.assertIn("background-color: var(--tg-surface) !important", css)
        self.assertIn("color: var(--tg-muted) !important", css)

if __name__ == "__main__":
    unittest.main()
