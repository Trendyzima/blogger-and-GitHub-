#!/usr/bin/env python3
"""Resolve Testagram's canonical Blogger blog ID from the shared CI setting."""
from __future__ import annotations

import re
import sys
from urllib.parse import urlsplit

def resolve_blog_id(value: str | None) -> str:
    raw = (value or "").strip()
    if not raw:
        raise ValueError("BLOGGER_BLOG_ID is optional; supply an explicit numeric ID or Blogger feeds URL when configuring a platform editorial destination.")
    if re.fullmatch(r"[0-9]{5,30}", raw):
        return raw

    try:
        parsed = urlsplit(raw)
    except ValueError as exc:
        raise ValueError("BLOGGER_BLOG_ID must be a numeric ID or a recognized Blogger URL") from exc

    host = (parsed.hostname or "").lower().rstrip(".")
    match = re.fullmatch(r"/feeds/([0-9]{5,30})(?:/.*)?", parsed.path)
    if parsed.scheme in {"http", "https"} and host in {"blogger.com", "www.blogger.com"} and match:
        return match.group(1)

    raise ValueError(
        "Unrecognized BLOGGER_BLOG_ID value. Supply the numeric Blogger ID "
        "or the Blogger feeds URL for the intended account."
    )


if __name__ == "__main__":
    try:
        print(resolve_blog_id(sys.argv[1] if len(sys.argv) > 1 else ""))
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(2)
