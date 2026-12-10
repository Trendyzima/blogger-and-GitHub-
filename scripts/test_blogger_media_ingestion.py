#!/usr/bin/env python3
"""Read-only acceptance probe for a draft uploaded manually through Blogger's native editor.

This script never uploads, creates, edits, publishes or deletes Blogger content.
It reads one explicitly selected draft and verifies its Blogger-hosted image/video
references. Use only a dedicated non-production test blog.
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser

BLOGGER_API = "https://www.googleapis.com/blogger/v3"
PRODUCTION_BLOG_ID = "1886380885620318522"
MEDIA_HOSTS = {"blogger.googleusercontent.com", "bp.blogspot.com"}


def required_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def validate_test_blog_id(value: str) -> str:
    blog_id = value.strip()
    if not re.fullmatch(r"\d{5,30}", blog_id):
        raise RuntimeError("BLOGGER_TEST_BLOG_ID must be a numeric Blogger ID")
    if blog_id == PRODUCTION_BLOG_ID:
        raise RuntimeError("Refusing to inspect the configured production Blogger blog; use a dedicated non-production test blog")
    return blog_id


def validate_test_post_id(value: str) -> str:
    post_id = value.strip()
    if not re.fullmatch(r"\d{5,30}", post_id):
        raise RuntimeError("BLOGGER_TEST_POST_ID must be a numeric Blogger post ID")
    return post_id


def access_token() -> str:
    import urllib.parse
    values = {
        "client_id": required_env("BLOGGER_CLIENT_ID"),
        "client_secret": required_env("BLOGGER_CLIENT_SECRET"),
        "refresh_token": required_env("BLOGGER_REFRESH_TOKEN"),
        "grant_type": "refresh_token",
    }
    request = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=urllib.parse.urlencode(values).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Google OAuth failed with HTTP {exc.code}: {detail[:1000]}") from exc
    token = payload.get("access_token")
    if not token:
        raise RuntimeError("Google OAuth did not return an access token")
    return token


def get_json(url: str, token: str) -> dict:
    request = urllib.request.Request(
        url,
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            if response.status != 200:
                raise RuntimeError(f"Blogger API returned HTTP {response.status}")
            raw = response.read(2 * 1024 * 1024 + 1)
            if len(raw) > 2 * 1024 * 1024:
                raise RuntimeError("Blogger post response exceeded the 2 MB safety bound")
            return json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Blogger API returned HTTP {exc.code}: {detail[:1200]}") from exc


class MediaHTMLParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.images: set[str] = set()
        self.videos: set[str] = set()
        self.native_embeds: set[str] = set()

    def handle_starttag(self, tag: str, attrs) -> None:
        values = dict(attrs)
        src = (values.get("src") or "").strip()
        if not src:
            return
        if tag.lower() == "img":
            self.images.add(src)
        elif tag.lower() in {"video", "source"}:
            self.videos.add(src)
        elif tag.lower() == "iframe" and is_native_video_embed(src):
            self.native_embeds.add(src)


def safe_https_url(value: str):
    try:
        parsed = urllib.parse.urlsplit(value)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.port:
            return None
        return parsed
    except ValueError:
        return None


def is_blogger_media_url(value: str) -> bool:
    parsed = safe_https_url(value)
    if not parsed:
        return False
    host = (parsed.hostname or "").lower()
    return host in MEDIA_HOSTS or host.endswith(".blogger.googleusercontent.com") or host.endswith(".bp.blogspot.com")


def is_native_video_embed(value: str) -> bool:
    parsed = safe_https_url(value)
    if not parsed or (parsed.hostname or "").lower() != "www.blogger.com" or parsed.path != "/video.g":
        return False
    token = (urllib.parse.parse_qs(parsed.query).get("token") or [""])[0]
    return len(token) >= 8


def redacted_url(value: str) -> dict:
    parsed = urllib.parse.urlsplit(value)
    return {"host": parsed.hostname, "path": parsed.path, "queryRedacted": bool(parsed.query)}


def verify_media(value: str, kind: str) -> dict:
    parsed = safe_https_url(value)
    if not parsed or not is_blogger_media_url(value):
        raise RuntimeError(f"{kind} reference is not an HTTPS Blogger media URL")
    request = urllib.request.Request(
        value,
        headers={"Range": "bytes=0-4095", "Accept": "*/*", "User-Agent": "Testagram-Blogger-Media-ReadOnly-Probe/1.0"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            final = safe_https_url(response.geturl())
            if not final or not is_blogger_media_url(response.geturl()):
                raise RuntimeError("Media response redirected outside the Blogger media host family")
            mime = (response.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            sample = response.read(4096)
            if not sample:
                raise RuntimeError("Blogger media response was empty")
            if kind == "image":
                signatures = {
                    "image/jpeg": sample.startswith(b"\xff\xd8\xff"),
                    "image/png": sample.startswith(b"\x89PNG\r\n\x1a\n"),
                    "image/gif": sample.startswith((b"GIF87a", b"GIF89a")),
                    "image/webp": len(sample) >= 12 and sample[:4] == b"RIFF" and sample[8:12] == b"WEBP",
                    "image/avif": len(sample) >= 12 and sample[4:8] == b"ftyp" and sample[8:12] in (b"avif", b"avis"),
                }
                if mime not in signatures or not signatures[mime]:
                    raise RuntimeError(f"Image MIME/signature mismatch: {mime or 'missing MIME'}")
            else:
                if response.status != 206:
                    raise RuntimeError("Direct Blogger video did not honor byte-range request (HTTP 206 required)")
                if not re.match(r"^bytes 0-\d+/\d+$", response.headers.get("Content-Range") or "", re.I):
                    raise RuntimeError("Direct Blogger video returned no valid Content-Range")
                signatures = {
                    "video/mp4": len(sample) >= 8 and sample[4:8] == b"ftyp",
                    "video/webm": sample.startswith(b"\x1a\x45\xdf\xa3"),
                    "video/ogg": sample.startswith(b"OggS"),
                }
                if mime not in signatures or not signatures[mime]:
                    raise RuntimeError(f"Video MIME/signature mismatch: {mime or 'missing MIME'}")
            return {"verified": True, "kind": kind, "mimeType": mime, "httpStatus": response.status,
                    "rangeVerified": response.status == 206, "reference": redacted_url(value)}
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Blogger {kind} media returned HTTP {exc.code}") from exc


def verify_native_video(value: str) -> dict:
    if not is_native_video_embed(value):
        raise RuntimeError("Native video must be an HTTPS www.blogger.com/video.g embed with a token")
    request = urllib.request.Request(
        value,
        headers={"Accept": "text/html", "User-Agent": "Testagram-Blogger-Media-ReadOnly-Probe/1.0"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            final = safe_https_url(response.geturl())
            sample = response.read(65536)
            mime = (response.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            if response.status != 200 or mime not in {"text/html", "application/xhtml+xml"} or not sample:
                raise RuntimeError("Blogger native video player did not return a readable HTML response")
            if not final or (final.hostname or "").lower() not in {"www.blogger.com", "blogger.com"}:
                raise RuntimeError("Blogger native video player redirected outside Blogger")
            return {"verified": True, "kind": "video", "verificationMode": "blogger-native-video-embed",
                    "httpStatus": response.status, "rangeVerified": False, "reference": redacted_url(value)}
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Blogger native video player returned HTTP {exc.code}") from exc


def main() -> int:
    blog_id = validate_test_blog_id(required_env("BLOGGER_TEST_BLOG_ID"))
    post_id = validate_test_post_id(required_env("BLOGGER_TEST_POST_ID"))
    token = access_token()
    blog_path = f"{BLOGGER_API}/blogs/{urllib.parse.quote(blog_id, safe='')}/posts"
    query = {
        "status": "draft",
        "view": "AUTHOR",
        "fetchBodies": "false",
        "orderBy": "updated",
        "maxResults": "50",
    }
    next_page_token = None
    draft_list_pages = 0
    draft_was_listed = False
    while draft_list_pages < 20:
        page_query = dict(query)
        if next_page_token:
            page_query["pageToken"] = next_page_token
        list_url = blog_path + "?" + urllib.parse.urlencode(page_query)
        page = get_json(list_url, token)
        items = page.get("items") if isinstance(page.get("items"), list) else []
        if any(str(item.get("id") or "") == post_id for item in items if isinstance(item, dict)):
            draft_was_listed = True
            draft_list_pages += 1
            break
        next_page_token = page.get("nextPageToken")
        draft_list_pages += 1
        if not next_page_token:
            break
    if not draft_was_listed:
        raise RuntimeError("Selected post was not found in Blogger's paginated draft list")

    url = f"{blog_path}/{urllib.parse.quote(post_id, safe='')}?fetchBody=true&fetchImages=true&view=AUTHOR"
    post = get_json(url, token)
    if str(post.get("id") or "") != post_id:
        raise RuntimeError("Blogger returned a different post ID than the explicitly selected draft")
    returned_blog = str(post.get("blog", {}).get("id") or post.get("blogId") or blog_id)
    if returned_blog != blog_id:
        raise RuntimeError("Blogger returned a post belonging to a different blog")
    status = str(post.get("status") or "").upper()
    is_draft = status == "DRAFT" or (not status and post.get("published") is None)
    if not is_draft:
        raise RuntimeError("Selected Blogger post is not an unpublished draft; this read-only probe will not inspect a live post")

    html = str(post.get("content") or "")
    parser = MediaHTMLParser()
    parser.feed(html)
    image_fields = post.get("images") if isinstance(post.get("images"), list) else []
    for item in image_fields:
        if isinstance(item, dict) and isinstance(item.get("url"), str):
            parser.images.add(item["url"])
    media_content = post.get("media$") or {}
    for item in media_content.get("content", []) if isinstance(media_content, dict) else []:
        if not isinstance(item, dict) or not isinstance(item.get("url"), str):
            continue
        mime = str(item.get("type") or "").lower()
        if mime.startswith("image/"):
            parser.images.add(item["url"])
        elif mime.startswith("video/"):
            parser.videos.add(item["url"])

    images = sorted(url for url in parser.images if is_blogger_media_url(url))[:10]
    direct_videos = sorted(url for url in parser.videos if is_blogger_media_url(url))[:10]
    native_videos = sorted(parser.native_embeds)[:10]
    if not images:
        raise RuntimeError("Selected Blogger draft contains no supported Blogger-hosted image URL")
    if not direct_videos and not native_videos:
        raise RuntimeError("Selected Blogger draft contains no supported Blogger-hosted video URL or native video player embed")

    results = []
    for item in images:
        results.append(verify_media(item, "image"))
    for item in direct_videos:
        results.append(verify_media(item, "video"))
    for item in native_videos:
        results.append(verify_native_video(item))

    print(json.dumps({
        "readOnly": True,
        "blogId": blog_id,
        "postId": post_id,
        "isDraft": True,
        "draftListed": True,
        "draftListPagesVisited": draft_list_pages,
        "title": str(post.get("title") or "")[:200],
        "imageCountVerified": sum(1 for item in results if item["kind"] == "image"),
        "videoCountVerified": sum(1 for item in results if item["kind"] == "video"),
        "results": results,
        "writesPerformed": 0,
        "deletionsPerformed": 0,
    }, indent=2))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
