import tempfile
import unittest
from unittest.mock import MagicMock, patch
from pathlib import Path

from scripts.test_blogger_media_ingestion import (
    blogger_media_urls,
    multipart,
    validate_test_blog_id,
    verify_media_url,
)


class BloggerMediaProbeTests(unittest.TestCase):
    def test_refuses_production_blog_id(self):
        with self.assertRaisesRegex(RuntimeError, "production Blogger blog"):
            validate_test_blog_id("1886380885620318522")

    def test_requires_numeric_dedicated_test_blog_id(self):
        self.assertEqual(validate_test_blog_id("123456789012345"), "123456789012345")
        for value in ("", "abc", "123", "https://example.com"):
            with self.subTest(value=value), self.assertRaises(RuntimeError):
                validate_test_blog_id(value)

    def test_builds_google_multipart_related_body_without_mutating_file(self):
        payload = b"test-image-bytes"
        with tempfile.TemporaryDirectory() as directory:
            media = Path(directory) / "probe.jpg"
            media.write_bytes(payload)
            body, content_type = multipart(
                {"kind": "blogger#post", "title": "controlled probe"},
                media,
                "image/jpeg",
            )
        self.assertIn("multipart/related; boundary=", content_type)
        boundary = content_type.split("boundary=", 1)[1].encode()
        self.assertTrue(body.startswith(b"--" + boundary))
        self.assertIn(b"Content-Type: application/json; charset=UTF-8", body)
        self.assertIn(b"Content-Type: image/jpeg", body)
        self.assertIn(payload, body)
        self.assertTrue(body.endswith(b"--" + boundary + b"--\r\n"))

    @patch("scripts.test_blogger_media_ingestion.urllib.request.urlopen")
    def test_verifies_media_bytes_and_expected_content_type(self, urlopen):
        response = MagicMock()
        response.status = 206
        response.headers = {"Content-Type": "image/jpeg"}
        response.geturl.return_value = "https://blogger.googleusercontent.com/img/a/test.jpg"
        response.read.return_value = b"jpeg-data"
        response.__enter__.return_value = response
        response.__exit__.return_value = False
        urlopen.return_value = response
        result = verify_media_url("https://blogger.googleusercontent.com/img/a/test.jpg", "image")
        self.assertEqual(result["contentType"], "image/jpeg")
        self.assertEqual(result["bytesRead"], len(b"jpeg-data"))
        with self.assertRaisesRegex(RuntimeError, "Expected video"):
            verify_media_url("https://blogger.googleusercontent.com/img/a/test.jpg", "video")

    def test_only_recognizes_blogger_media_hosts(self):
        urls = blogger_media_urls(
            '<img src="https://blogger.googleusercontent.com/img/a/test.jpg">'
            '<video src="https://video.bp.blogspot.com/test.mp4"></video>'
            '<img src="https://evil.example/test.jpg">'
        )
        self.assertEqual(len(urls), 2)
        self.assertTrue(all("blogger.googleusercontent.com" in url or "bp.blogspot.com" in url for url in urls))


if __name__ == "__main__":
    unittest.main()
