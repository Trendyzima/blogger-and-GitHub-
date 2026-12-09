import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import test_blogger_media_ingestion as probe


class BloggerMediaProbeSafetyTests(unittest.TestCase):
    def test_probe_rejects_empty_and_oversized_files_before_network(self):
        with tempfile.TemporaryDirectory() as directory:
            empty = Path(directory) / "empty.png"
            empty.write_bytes(b"")
            with self.assertRaisesRegex(RuntimeError, "non-empty"):
                probe.probe("123456789012345", "token", empty, "image", False)

            oversized = Path(directory) / "large.png"
            oversized.write_bytes(b"x" * (probe.MAX_PROBE_BYTES + 1))
            with patch.object(probe, "http_json") as request:
                with self.assertRaisesRegex(RuntimeError, "no larger than"):
                    probe.probe("123456789012345", "token", oversized, "image", False)
                request.assert_not_called()

    def test_unverified_upload_draft_is_retained_even_when_cleanup_requested(self):
        with tempfile.TemporaryDirectory() as directory:
            image = Path(directory) / "probe.png"
            image.write_bytes(b"\x89PNG\r\n\x1a\n" + b"test-image")
            with patch.object(probe, "http_json", side_effect=[{"id": "draft-1"}, {
                "id": "draft-1", "title": "probe", "status": "DRAFT", "content": "<p>probe</p>"
            }]) as request, patch("urllib.request.urlopen") as delete_request:
                result = probe.probe("123456789012345", "token", image, "image", True)
            self.assertFalse(result["mediaVerified"])
            self.assertIn("draft retained", result["cleanup"])
            self.assertIn("no verified media URL", result["delayedReadback"])
            self.assertEqual(request.call_count, 2)
            delete_request.assert_not_called()

    def test_cleanup_never_runs_without_proven_draft_status(self):
        with tempfile.TemporaryDirectory() as directory:
            image = Path(directory) / "probe.png"
            image.write_bytes(b"\x89PNG\r\n\x1a\n" + b"test-image")
            media_url = "https://blogger.googleusercontent.com/img/example.png"
            verified = {"status": 206, "contentType": "image/png", "bytesRead": 10,
                        "finalHost": "blogger.googleusercontent.com", "rangeVerified": True}
            with patch.object(probe, "http_json", side_effect=[{"id": "draft-2"}, {
                "id": "draft-2", "title": "probe", "status": "PUBLISHED",
                "content": f'<img src="{media_url}">'
            }]), patch.object(probe, "verify_media_url", return_value=verified), patch("urllib.request.urlopen") as delete_request:
                with self.assertRaisesRegex(RuntimeError, "refusing to delete"):
                    probe.probe("123456789012345", "token", image, "image", True)
            delete_request.assert_not_called()


if __name__ == "__main__":
    unittest.main()
