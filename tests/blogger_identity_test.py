import unittest

from scripts.resolve_blogger_blog_id import CANONICAL_BLOG_ID, resolve_blog_id


class BloggerIdentityResolutionTests(unittest.TestCase):
    def test_empty_setting_uses_verified_existing_account(self):
        self.assertEqual(resolve_blog_id(""), CANONICAL_BLOG_ID)
        self.assertEqual(resolve_blog_id(None), CANONICAL_BLOG_ID)

    def test_numeric_id_is_trimmed(self):
        self.assertEqual(resolve_blog_id("  1886380885620318522\n"), CANONICAL_BLOG_ID)

    def test_blogger_feed_url_extracts_numeric_id(self):
        self.assertEqual(
            resolve_blog_id("https://www.blogger.com/feeds/1886380885620318522/posts/default"),
            CANONICAL_BLOG_ID,
        )

    def test_existing_blogspot_url_preserves_account_identity(self):
        self.assertEqual(
            resolve_blog_id("https://hotladiesprettynyash.blogspot.com/"),
            CANONICAL_BLOG_ID,
        )

    def test_unknown_url_is_rejected_instead_of_silently_switching_blogs(self):
        with self.assertRaises(ValueError):
            resolve_blog_id("https://another-blog.blogspot.com/")


if __name__ == "__main__":
    unittest.main()
