#!/usr/bin/env python3
"""Safely probe Blogger Posts.insert multipart media ingestion on a dedicated test blog.

This is an opt-in integration probe, not a production upload implementation.
It refuses the configured production blog ID and never reads credentials from
repository files. Each successful probe creates an unpublished draft on the
explicit test blog. Drafts are retained for manual inspection unless
--cleanup-posts is supplied.
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BLOGGER_API = "https://www.googleapis.com/blogger/v3"
BLOGGER_UPLOAD = "https://www.googleapis.com/upload/blogger/v3"
MAX_PROBE_BYTES = 25 * 1024 * 1024
PRODUCTION_BLOG_ID = "1886380885620318522"
MEDIA_HOST = re.compile(r"^(?:[^.]+\.)*(?:blogger\.googleusercontent\.com|bp\.blogspot\.com)$", re.I)


def required_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def http_json(url: str, token: str, data: bytes | None = None, content_type: str = "application/json") -> dict:
    request = urllib.request.Request(
        url,
        data=data,
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json", "Content-Type": content_type},
        method="POST" if data is not None else "GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            raw = response.read()
            return json.loads(raw.decode("utf-8")) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} from Blogger: {detail[:1600]}") from exc


def validate_test_blog_id(value: str) -> str:
    blog_id = value.strip()
    if not re.fullmatch(r"\d{5,30}", blog_id):
        raise RuntimeError("BLOGGER_TEST_BLOG_ID must be a numeric Blogger ID")
    if blog_id == PRODUCTION_BLOG_ID:
        raise RuntimeError("Refusing to probe the production Blogger blog; create/use a dedicated test blog")
    return blog_id


def access_token() -> str:
    values = {
        "client_id": required_env("BLOGGER_CLIENT_ID"),
        "client_secret": required_env("BLOGGER_CLIENT_SECRET"),
        "refresh_token": required_env("BLOGGER_REFRESH_TOKEN"),
        "grant_type": "refresh_token",
    }
    data = urllib.parse.urlencode(values).encode()
    request = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Google OAuth failed with HTTP {exc.code}: {detail[:1200]}") from exc
    token = payload.get("access_token")
    if not token:
        raise RuntimeError("Google OAuth did not return an access token")
    return token


def multipart(metadata: dict, file_path: Path, mime_type: str) -> tuple[bytes, str]:
    boundary = "testagram_" + secrets.token_hex(18)
    content = file_path.read_bytes()
    head = (
        f"--{boundary}\r\n"
        "Content-Type: application/json; charset=UTF-8\r\n\r\n"
        + json.dumps(metadata, separators=(",", ":"))
        + "\r\n"
        f"--{boundary}\r\n"
        f"Content-Type: {mime_type}\r\n"
        f"Content-Transfer-Encoding: binary\r\n\r\n"
    ).encode()
    tail = f"\r\n--{boundary}--\r\n".encode()
    return head + content + tail, f"multipart/related; boundary={boundary}"


def blogger_media_urls(value: str) -> list[str]:
    candidates = re.findall(r"""https://[^\s\"'<>]+""", value or "", re.I)
    return sorted({url.rstrip(".,);") for url in candidates if MEDIA_HOST.match(urllib.parse.urlsplit(url).hostname or "")})


def blogger_native_video_embeds(value: str) -> list[str]:
    candidates = re.findall(r"<iframe\b[^>]{0,8192}\bsrc\s*=\s*([\"'])(.*?)\1", value or "", re.I | re.S)
    result = set()
    for _, raw in candidates:
        raw = raw.replace("&amp;", "&").strip()
        parsed = urllib.parse.urlsplit(raw)
        query = urllib.parse.parse_qs(parsed.query)
        if (parsed.scheme == "https" and parsed.hostname == "www.blogger.com" and
                parsed.path == "/video.g" and not parsed.username and not parsed.password and
                not parsed.port and len((query.get("token") or [""])[0]) >= 8):
            result.add(raw)
    return sorted(result)[:4]


def verify_native_video_embed(url: str) -> dict:
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme != "https" or parsed.hostname != "www.blogger.com" or
            parsed.path != "/video.g" or not len((urllib.parse.parse_qs(parsed.query).get("token") or [""])[0]) >= 8):
        raise RuntimeError("Native video embed must be an HTTPS Blogger video.g URL with a valid token")
    request = urllib.request.Request(url, headers={"Accept": "text/html", "User-Agent": "Testagram-Blogger-Media-Probe/1.0"}, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            content_type = (response.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            sample = response.read(65536)
            final = urllib.parse.urlsplit(response.geturl())
            if response.status != 200 or not sample or content_type not in {"text/html", "application/xhtml+xml"}:
                raise RuntimeError("Blogger native video player did not return a readable HTML player response")
            if final.scheme != "https" or final.hostname not in {"www.blogger.com", "blogger.com"}:
                raise RuntimeError("Blogger native video player redirected outside the Blogger host")
            return {"status": response.status, "contentType": content_type, "bytesRead": len(sample),
                    "finalHost": final.hostname, "verificationMode": "blogger-native-video-embed", "rangeVerified": False}
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Blogger native video player returned HTTP {exc.code}") from exc


def verify_media_url(url: str, expected_kind: str) -> dict:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or not MEDIA_HOST.match(parsed.hostname or ""):
        raise RuntimeError("Media URL must be HTTPS on a Blogger media host")
    if expected_kind not in ("image", "video"):
        raise RuntimeError("Expected media kind must be image or video")
    request = urllib.request.Request(
        url,
        headers={"Range": "bytes=0-4095", "Accept": "*/*", "User-Agent": "Testagram-Blogger-Media-Probe/1.0"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            content_type = (response.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            content_range = response.headers.get("Content-Range") or ""
            sample = response.read(4096)
            final_url = urllib.parse.urlsplit(response.geturl())
            final_host = (final_url.hostname or "").lower()
            if response.status not in (200, 206) or not sample:
                raise RuntimeError(f"Media URL returned HTTP {response.status} or an empty body")
            if final_url.scheme != "https" or not MEDIA_HOST.match(final_host):
                raise RuntimeError("Media URL redirected outside the verified HTTPS Blogger media host family")
            if response.status == 206 and not re.match(r"^bytes 0-\d+/\d+$", content_range, re.I):
                raise RuntimeError("Blogger returned a partial response without a valid Content-Range header")
            allowed = ({"image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"}
                       if expected_kind == "image" else {"video/mp4", "video/webm", "video/ogg"})
            if content_type not in allowed:
                raise RuntimeError(f"Expected {expected_kind} media but Blogger returned Content-Type {content_type or 'missing'}")
            if expected_kind == "video":
                if response.status != 206:
                    raise RuntimeError("Blogger video endpoint did not honor the byte-range request (HTTP 206 required)")
                signatures = {
                    "video/mp4": (b"ftyp",),
                    "video/webm": (b"\x1a\x45\xdf\xa3",),
                    "video/ogg": (b"OggS",),
                }
                if not any(signature in sample[:64] for signature in signatures[content_type]):
                    raise RuntimeError(f"Blogger video bytes do not match the declared {content_type} container")
            return {
                "status": response.status,
                "contentType": content_type,
                "bytesRead": len(sample),
                "finalHost": final_host,
                "rangeVerified": response.status == 206 and bool(content_range),
            }
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Blogger media readback returned HTTP {exc.code}") from exc


def probe(blog_id: str, token: str, path: Path, media_kind: str, cleanup: bool) -> dict:
    if not path.is_file():
        raise RuntimeError(f"{media_kind}: file does not exist: {path}")
    file_size = path.stat().st_size
    if file_size <= 0 or file_size > MAX_PROBE_BYTES:
        raise RuntimeError(f"{media_kind}: probe fixture must be non-empty and no larger than {MAX_PROBE_BYTES // (1024 * 1024)} MB")
    mime = mimetypes.guess_type(path.name)[0] or ("image/jpeg" if media_kind == "image" else "video/mp4")
    if media_kind == "image" and not mime.startswith("image/"):
        raise RuntimeError(f"Image probe file has non-image MIME type: {mime}")
    if media_kind == "video" and not mime.startswith("video/"):
        raise RuntimeError(f"Video probe file has non-video MIME type: {mime}")

    marker = secrets.token_hex(6)
    title = f"Testagram Blogger {media_kind} ingestion probe {marker}"
    # Keep a visible marker in the body so a Blogger-side readback can prove
    # exactly which controlled draft was returned by the upload request.
    metadata = {
        "kind": "blogger#post",
        "title": title,
        "content": f"<p>Controlled Testagram {media_kind} media-ingestion probe {marker}.</p>",
        "labels": ["testagram-media-ingestion-probe", media_kind],
    }
    body, content_type = multipart(metadata, path, mime)
    if len(body) > MAX_PROBE_BYTES + 64 * 1024:
        raise RuntimeError(f"{media_kind}: multipart request exceeded the bounded probe size")
    endpoint = (
        f"{BLOGGER_UPLOAD}/blogs/{urllib.parse.quote(blog_id, safe='')}/posts"
        "?uploadType=multipart&isDraft=true"
    )
    created = http_json(endpoint, token, body, content_type)
    post_id = str(created.get("id") or "")
    if not post_id:
        raise RuntimeError(f"{media_kind}: upload response had no Blogger post ID; response keys={sorted(created)}")

    readback_url = (
        f"{BLOGGER_API}/blogs/{urllib.parse.quote(blog_id, safe='')}/posts/"
        f"{urllib.parse.quote(post_id, safe='')}?fetchBody=true&fetchImages=true"
    )
    readback = http_json(readback_url, token)
    content = str(readback.get("content") or "")
    image_fields = readback.get("images") if isinstance(readback.get("images"), list) else []
    image_urls = [str(item.get("url")) for item in image_fields if isinstance(item, dict) and item.get("url")]
    media_urls = sorted(set(blogger_media_urls(content + " " + " ".join(image_urls))))
    native_video_urls = blogger_native_video_embeds(content) if media_kind == "video" else []
    verified_media = []
    for media_url in media_urls:
        try:
            verified_media.append({"url": media_url, **verify_media_url(media_url, media_kind)})
        except RuntimeError:
            continue
    for embed_url in native_video_urls:
        try:
            verified_media.append({"url": embed_url, **verify_native_video_embed(embed_url)})
        except RuntimeError:
            continue
    status = str(readback.get("status") or "").upper()
    is_draft = status == "DRAFT" or (not status and readback.get("published") is None)
    result = {
        "kind": media_kind,
        "postId": post_id,
        "title": readback.get("title"),
        "isDraft": is_draft,
        "readback": True,
        "bloggerMediaUrls": media_urls,
        "nativeVideoEmbedUrls": native_video_urls,
        "mediaVerified": bool(verified_media),
        "verifiedMedia": verified_media,
        "postUrl": readback.get("url"),
        "cleanup": "not requested",
        "delayedReadback": "not requested; draft retained",
    }
    if cleanup:
        if not verified_media:
            result["cleanup"] = "not performed: Blogger-hosted media URL was not independently verified; draft retained for forensic inspection"
            result["delayedReadback"] = "not performed because no verified media URL exists"
            return result
        if not is_draft:
            raise RuntimeError(f"{media_kind}: refusing to delete Blogger post {post_id} because readback did not prove it is an unpublished draft; inspect the dedicated test blog immediately")
        delete_url = f"{BLOGGER_API}/blogs/{urllib.parse.quote(blog_id, safe='')}/posts/{urllib.parse.quote(post_id, safe='')}"
        request = urllib.request.Request(delete_url, headers={"Authorization": f"Bearer {token}"}, method="DELETE")
        try:
            with urllib.request.urlopen(request, timeout=30):
                result["cleanup"] = "unpublished draft deleted"
        except urllib.error.HTTPError as exc:
            result["cleanup"] = f"draft cleanup failed with HTTP {exc.code}; inspect test blog manually"
            result["mediaVerified"] = False
        if result["cleanup"] == "unpublished draft deleted":
            # A URL that works only while its draft exists is not a durable media store.
            time.sleep(60)
            delayed = []
            for item in verified_media:
                try:
                    check = verify_native_video_embed if item.get("verificationMode") == "blogger-native-video-embed" else lambda value: verify_media_url(value, media_kind)
                    delayed.append({"url": item["url"], **check(item["url"])})
                except RuntimeError as exc:
                    delayed.append({"url": item["url"], "error": str(exc)})
            result["delayedReadback"] = delayed
            result["mediaVerified"] = bool(verified_media) and len(delayed) == len(verified_media) and all("error" not in item for item in delayed)
        else:
            result["delayedReadback"] = "not performed because draft cleanup failed"
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", type=Path, help="small, non-sensitive test image file")
    parser.add_argument("--video", type=Path, help="short, non-sensitive test video file")
    parser.add_argument("--cleanup-posts", action="store_true", help="delete probe draft posts after readback")
    args = parser.parse_args()

    blog_id = validate_test_blog_id(required_env("BLOGGER_TEST_BLOG_ID"))

    if not args.image and not args.video:
        raise RuntimeError("Supply --image and/or --video")
    token = access_token()
    results = []
    for kind, path in (("image", args.image), ("video", args.video)):
        if path:
            results.append(probe(blog_id, token, path, kind, args.cleanup_posts))
    print(json.dumps({"testBlogId": blog_id, "results": results}, indent=2))
    if any(not item["mediaVerified"] for item in results):
        print("MEDIA INGESTION NOT PROVEN: the returned Blogger post did not contain a verified Blogger-hosted media URL.", file=sys.stderr)
        return 2
    print("Blogger-hosted media URL readback succeeded for every requested probe.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
