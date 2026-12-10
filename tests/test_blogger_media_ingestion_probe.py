import contextlib
import io
import json
import unittest
import urllib.parse
from unittest.mock import patch

from scripts import test_blogger_media_ingestion as probe


class FakeResponse:
    def __init__(self, url, status, headers, body):
        self.status = status
        self.headers = headers
        self._url = url
        self._body = body

    def geturl(self):
        return self._url

    def read(self, size=-1):
        return self._body if size < 0 else self._body[:size]

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return None


class BloggerMediaProbeSafetyTests(unittest.TestCase):
    def test_blog_and_post_ids_are_numeric_and_production_blog_is_refused(self):
        self.assertEqual(probe.validate_test_blog_id("123456789012345"), "123456789012345")
        self.assertEqual(probe.validate_test_post_id("987654321012345"), "987654321012345")
        with self.assertRaisesRegex(RuntimeError, "production Blogger blog"):
            probe.validate_test_blog_id(probe.PRODUCTION_BLOG_ID)
        with self.assertRaisesRegex(RuntimeError, "numeric Blogger ID"):
            probe.validate_test_blog_id("not-a-blog")
        with self.assertRaisesRegex(RuntimeError, "numeric Blogger post ID"):
            probe.validate_test_post_id("not-a-post")

    def test_html_parser_extracts_only_supported_blogger_image_and_video_references(self):
        parser = probe.MediaHTMLParser()
        parser.feed(
            '<img src="https://blogger.googleusercontent.com/img/photo.png">'
            '<video src="https://blogger.googleusercontent.com/video/clip.mp4"></video>'
            '<iframe src="https://www.blogger.com/video.g?token=abcdef1234567890"></iframe>'
            '<img src="https://evil.example/photo.png">'
            '<iframe src="https://evil.example/video.g?token=abcdef1234567890"></iframe>'
        )
        self.assertEqual(len([x for x in parser.images if probe.is_blogger_media_url(x)]), 1)
        self.assertEqual(len([x for x in parser.videos if probe.is_blogger_media_url(x)]), 1)
        self.assertEqual(len(parser.native_embeds), 1)

    def test_native_video_embed_requires_exact_https_blogger_host_path_and_token(self):
        self.assertTrue(probe.is_native_video_embed("https://www.blogger.com/video.g?token=abcdef1234567890"))
        self.assertFalse(probe.is_native_video_embed("http://www.blogger.com/video.g?token=abcdef1234567890"))
        self.assertFalse(probe.is_native_video_embed("https://evil.example/video.g?token=abcdef1234567890"))
        self.assertFalse(probe.is_native_video_embed("https://www.blogger.com/video.g?token=x"))

    def test_image_verification_checks_origin_mime_and_binary_signature(self):
        url = "https://blogger.googleusercontent.com/img/photo.png"
        response = FakeResponse(url, 200, {"Content-Type": "image/png"}, b"\x89PNG\r\n\x1a\n" + b"payload")
        with patch("urllib.request.urlopen", return_value=response):
            result = probe.verify_media(url, "image")
        self.assertTrue(result["verified"])
        self.assertEqual(result["mimeType"], "image/png")
        self.assertFalse(result["rangeVerified"])
        self.assertNotIn("token", json.dumps(result))

    def test_direct_video_verification_requires_range_and_signature(self):
        url = "https://blogger.googleusercontent.com/video/clip.mp4"
        response = FakeResponse(url, 206, {"Content-Type": "video/mp4", "Content-Range": "bytes 0-11/1000"},
                                b"\x00\x00\x00\x18ftypisom")
        with patch("urllib.request.urlopen", return_value=response):
            result = probe.verify_media(url, "video")
        self.assertTrue(result["verified"])
        self.assertTrue(result["rangeVerified"])
        self.assertEqual(result["mimeType"], "video/mp4")

    def test_native_video_player_verification_checks_html_and_blogger_origin(self):
        url = "https://www.blogger.com/video.g?token=abcdef1234567890"
        response = FakeResponse(url, 200, {"Content-Type": "text/html; charset=utf-8"}, b"<html><video></video></html>")
        with patch("urllib.request.urlopen", return_value=response):
            result = probe.verify_native_video(url)
        self.assertEqual(result["verificationMode"], "blogger-native-video-embed")
        self.assertFalse(result["rangeVerified"])
        self.assertTrue(result["reference"]["queryRedacted"])

    def test_main_is_read_only_and_requires_a_draft_with_image_and_video(self):
        image = "https://blogger.googleusercontent.com/img/photo.png"
        video = "https://www.blogger.com/video.g?token=abcdef1234567890"
        post = {
            "id": "987654321012345",
            "blog": {"id": "123456789012345"},
            "status": "DRAFT",
            "title": "Native editor media acceptance",
            "content": f'<img src="{image}"><iframe src="{video}"></iframe>',
        }
        image_response = FakeResponse(image, 200, {"Content-Type": "image/png"}, b"\x89PNG\r\n\x1a\n" + b"payload")
        video_response = FakeResponse(video, 200, {"Content-Type": "text/html"}, b"<html>player</html>")

        def open_url(request, timeout=45):
            target = request.full_url
            return video_response if "www.blogger.com/video.g" in target else image_response

        env = {
            "BLOGGER_TEST_BLOG_ID": "123456789012345",
            "BLOGGER_TEST_POST_ID": "987654321012345",
            "BLOGGER_CLIENT_ID": "client-id",
            "BLOGGER_CLIENT_SECRET": "client-secret",
            "BLOGGER_REFRESH_TOKEN": "refresh-token",
        }
        output = io.StringIO()
        with patch.dict("os.environ", env, clear=False), \
             patch.object(probe, "access_token", return_value="access-token"), \
             patch.object(probe, "get_json", return_value=post) as read_post, \
             patch("urllib.request.urlopen", side_effect=open_url) as network, \
             contextlib.redirect_stdout(output):
            self.assertEqual(probe.main(), 0)
        result = json.loads(output.getvalue())
        self.assertTrue(result["readOnly"])
        self.assertEqual(result["writesPerformed"], 0)
        self.assertEqual(result["deletionsPerformed"], 0)
        self.assertEqual(result["imageCountVerified"], 1)
        self.assertEqual(result["videoCountVerified"], 1)
        read_post.assert_called_once()
        request_url = read_post.call_args.args[0]
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(request_url).query)
        self.assertEqual(query.get("view"), ["AUTHOR"])
        self.assertNotIn("fetchBody", query)
        self.assertNotIn("fetchImages", query)
        self.assertEqual(network.call_count, 2)

    def test_main_rejects_a_post_returned_from_a_different_blog(self):
        post = {"id": "987654321012345", "blog": {"id": "555555555555555"},
                "status": "DRAFT", "title": "Wrong blog", "content": ""}
        env = {
            "BLOGGER_TEST_BLOG_ID": "123456789012345",
            "BLOGGER_TEST_POST_ID": "987654321012345",
            "BLOGGER_CLIENT_ID": "client-id",
            "BLOGGER_CLIENT_SECRET": "client-secret",
            "BLOGGER_REFRESH_TOKEN": "refresh-token",
        }
        with patch.dict("os.environ", env, clear=False), \\
             patch.object(probe, "access_token", return_value="access-token"), \\
             patch.object(probe, "get_json", return_value=post), \\
             patch("urllib.request.urlopen") as network:
            with self.assertRaisesRegex(RuntimeError, "different blog"):
                probe.main()
            network.assert_not_called()

    def test_main_refuses_published_posts_without_modifying_them(self):
        post = {"id": "987654321012345", "blog": {"id": "123456789012345"},
                "status": "LIVE", "published": "2026-12-01T00:00:00Z", "content": ""}
        env = {
            "BLOGGER_TEST_BLOG_ID": "123456789012345",
            "BLOGGER_TEST_POST_ID": "987654321012345",
            "BLOGGER_CLIENT_ID": "client-id",
            "BLOGGER_CLIENT_SECRET": "client-secret",
            "BLOGGER_REFRESH_TOKEN": "refresh-token",
        }
        with patch.dict("os.environ", env, clear=False), \
             patch.object(probe, "access_token", return_value="access-token"), \
             patch.object(probe, "get_json", return_value=post), \
             patch("urllib.request.urlopen") as network:
            with self.assertRaisesRegex(RuntimeError, "not an unpublished draft"):
                probe.main()
            network.assert_not_called()

    def test_script_has_no_upload_or_delete_implementation(self):
        self.assertFalse(hasattr(probe, "multipart"))
        self.assertFalse(hasattr(probe, "probe"))
        self.assertFalse(hasattr(probe, "BLOGGER_UPLOAD"))
        self.assertIn("never uploads, creates, edits, publishes or deletes", probe.__doc__)


if __name__ == "__main__":
    unittest.main()
