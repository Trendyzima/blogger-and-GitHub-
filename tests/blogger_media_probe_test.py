import unittest

from scripts import test_blogger_media_ingestion as probe


class BloggerMediaProbeTests(unittest.TestCase):
    def test_refuses_production_blog_id(self):
        with self.assertRaisesRegex(RuntimeError, "production Blogger blog"):
            probe.validate_test_blog_id(probe.PRODUCTION_BLOG_ID)

    def test_requires_numeric_dedicated_blog_and_post_ids(self):
        self.assertEqual(probe.validate_test_blog_id("123456789012345"), "123456789012345")
        self.assertEqual(probe.validate_test_post_id("987654321012345"), "987654321012345")
        for value in ("", "abc", "123", "https://example.com"):
            with self.subTest(value=value), self.assertRaises(RuntimeError):
                probe.validate_test_blog_id(value)

    def test_only_recognizes_https_blogger_media_hosts(self):
        self.assertTrue(probe.is_blogger_media_url("https://blogger.googleusercontent.com/img/a/test.jpg"))
        self.assertTrue(probe.is_blogger_media_url("https://video.bp.blogspot.com/test.mp4"))
        self.assertFalse(probe.is_blogger_media_url("https://evil.example/test.jpg"))
        self.assertFalse(probe.is_blogger_media_url("http://blogger.googleusercontent.com/test.jpg"))

    def test_native_video_embed_is_allowlisted_and_token_bounded(self):
        self.assertTrue(probe.is_native_video_embed("https://www.blogger.com/video.g?token=abcdef1234567890"))
        self.assertFalse(probe.is_native_video_embed("https://evil.example/video.g?token=abcdef1234567890"))
        self.assertFalse(probe.is_native_video_embed("https://www.blogger.com/video.g?token=x"))

    def test_probe_has_no_upload_multipart_or_delete_operations(self):
        self.assertFalse(hasattr(probe, "multipart"))
        self.assertFalse(hasattr(probe, "probe"))
        self.assertFalse(hasattr(probe, "BLOGGER_UPLOAD"))
        self.assertIn("never uploads, creates, edits, publishes or deletes", probe.__doc__)


if __name__ == "__main__":
    unittest.main()
