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
        response.headers = {"Content-Type": "image/jpeg", "Content-Range": "bytes 0-8/9"}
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


    @patch("scripts.test_blogger_media_ingestion.urllib.request.urlopen")
    def test_video_readback_requires_mp4_signature_and_byte_range(self, urlopen):
        response = MagicMock()
        response.status = 206
        response.headers = {"Content-Type": "video/mp4", "Content-Range": "bytes 0-11/12"}
        response.geturl.return_value = "https://blogger.googleusercontent.com/video/a/test.mp4"
        response.read.return_value = b"\x00\x00\x00\x18ftypisom"
        response.__enter__.return_value = response
        response.__exit__.return_value = False
        urlopen.return_value = response
        result = verify_media_url("https://blogger.googleusercontent.com/video/a/test.mp4", "video")
        self.assertTrue(result["rangeVerified"])
        self.assertEqual(result["contentType"], "video/mp4")

    @patch("scripts.test_blogger_media_ingestion.urllib.request.urlopen")
    def test_video_readback_rejects_non_range_response(self, urlopen):
        response = MagicMock()
        response.status = 200
        response.headers = {"Content-Type": "video/mp4"}
        response.geturl.return_value = "https://blogger.googleusercontent.com/video/a/test.mp4"
        response.read.return_value = b"\x00\x00\x00\x18ftypisom"
        response.__enter__.return_value = response
        response.__exit__.return_value = False
        urlopen.return_value = response
        with self.assertRaisesRegex(RuntimeError, "HTTP 206 required"):
            verify_media_url("https://blogger.googleusercontent.com/video/a/test.mp4", "video")


    @patch("scripts.test_blogger_media_ingestion.time.sleep")
    @patch("scripts.test_blogger_media_ingestion.verify_media_url")
    @patch("scripts.test_blogger_media_ingestion.http_json")
    @patch("scripts.test_blogger_media_ingestion.urllib.request.urlopen")
    def test_cleanup_waits_and_rechecks_video_media_after_draft_deletion(self, urlopen, http_json, verify_media, sleep):
        media_url = "https://blogger.googleusercontent.com/video/a/probe.mp4"
        http_json.side_effect = [
            {"id": "987654321"},
            {"id": "987654321", "status": "DRAFT", "title": "Testagram Blogger video ingestion probe abc123", "content": f'<video src="{media_url}"></video>'},
        ]
        verify_media.side_effect = [
            {"status": 206, "contentType": "video/mp4", "bytesRead": 12, "finalHost": "blogger.googleusercontent.com", "rangeVerified": True},
            {"status": 206, "contentType": "video/mp4", "bytesRead": 12, "finalHost": "blogger.googleusercontent.com", "rangeVerified": True},
        ]
        response = MagicMock()
        response.__enter__.return_value = response
        response.__exit__.return_value = False
        urlopen.return_value = response
        with tempfile.TemporaryDirectory() as directory:
            media = Path(directory) / "probe.mp4"
            media.write_bytes(b"probe video bytes")
            from scripts.test_blogger_media_ingestion import probe
            with patch("scripts.test_blogger_media_ingestion.secrets.token_hex", return_value="abc123"):
                result = probe("123456789012345", "test-token", media, "video", True)
        self.assertTrue(result["mediaVerified"])
        self.assertEqual(result["cleanup"], "unpublished draft deleted")
        self.assertEqual(len(result["delayedReadback"]), 1)
        sleep.assert_called_once_with(60)
        self.assertEqual(verify_media.call_count, 2)

    @patch("scripts.test_blogger_media_ingestion.verify_media_url")
    @patch("scripts.test_blogger_media_ingestion.http_json")
    @patch("scripts.test_blogger_media_ingestion.urllib.request.urlopen")
    def test_cleanup_retains_draft_when_no_media_url_passes_verification(self, urlopen, http_json, verify_media):
        http_json.side_effect = [
            {"id": "987654321"},
            {"id": "987654321", "status": "DRAFT", "title": "Testagram Blogger video ingestion probe abc123", "content": "<p>Probe metadata only</p>"},
        ]
        with tempfile.TemporaryDirectory() as directory:
            media = Path(directory) / "probe.mp4"
            media.write_bytes(b"probe video bytes")
            from scripts.test_blogger_media_ingestion import probe
            with patch("scripts.test_blogger_media_ingestion.secrets.token_hex", return_value="abc123"):
                result = probe("123456789012345", "test-token", media, "video", True)
        self.assertFalse(result["mediaVerified"])
        self.assertIn("draft retained for inspection", result["cleanup"])
        self.assertIn("media verification failed", result["delayedReadback"])
        verify_media.assert_not_called()
        urlopen.assert_not_called()

    @patch("scripts.test_blogger_media_ingestion.verify_media_url")
    @patch("scripts.test_blogger_media_ingestion.http_json")
    @patch("scripts.test_blogger_media_ingestion.urllib.request.urlopen")
    def test_cleanup_refuses_to_delete_a_post_that_is_not_confirmed_as_draft(self, urlopen, http_json, verify_media):
        media_url = "https://blogger.googleusercontent.com/video/a/probe.mp4"
        http_json.side_effect = [
            {"id": "987654321"},
            {"id": "987654321", "status": "LIVE", "title": "Testagram Blogger video ingestion probe abc123", "published": "2026-12-08T00:00:00Z", "content": f'<video src="{media_url}"></video>'},
        ]
        verify_media.return_value = {"status": 206, "contentType": "video/mp4", "bytesRead": 12, "finalHost": "blogger.googleusercontent.com", "rangeVerified": True}
        with tempfile.TemporaryDirectory() as directory:
            media = Path(directory) / "probe.mp4"
            media.write_bytes(b"probe video bytes")
            from scripts.test_blogger_media_ingestion import probe
            with patch("scripts.test_blogger_media_ingestion.secrets.token_hex", return_value="abc123"):
                with self.assertRaisesRegex(RuntimeError, "refusing to delete.*unpublished draft"):
                    probe("123456789012345", "test-token", media, "video", True)
        urlopen.assert_not_called()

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
