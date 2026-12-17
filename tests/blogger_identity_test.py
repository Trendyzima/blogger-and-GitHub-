import unittest

from scripts.resolve_blogger_blog_id import resolve_blog_id


class BloggerIdentityResolutionTests(unittest.TestCase):
    def test_missing_platform_editorial_destination_must_be_explicit(self):
        with self.assertRaises(ValueError):
            resolve_blog_id("")
        with self.assertRaises(ValueError):
            resolve_blog_id(None)

    def test_numeric_id_is_trimmed(self):
        self.assertEqual(
            resolve_blog_id("  1886380885620318522\n"),
            "1886380885620318522",
        )

    def test_blogger_feed_url_extracts_numeric_id(self):
        self.assertEqual(
            resolve_blog_id("https://www.blogger.com/feeds/1886380885620318522/posts/default"),
            "1886380885620318522",
        )

    def test_legacy_platform_blogspot_url_is_not_silently_selected(self):
        with self.assertRaises(ValueError):
            resolve_blog_id("https://hotladiesprettynyash.blogspot.com/")

    def test_unknown_url_is_rejected_instead_of_silently_switching_blogs(self):
        with self.assertRaises(ValueError):
            resolve_blog_id("https://another-blog.blogspot.com/")


if __name__ == "__main__":
    unittest.main()
