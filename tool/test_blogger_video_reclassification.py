#!/usr/bin/env python3
"""Execute the Blogger-only Reels classification repair against an isolated SQLite D1 fixture."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
schema = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")
migration = (ROOT / "worker" / "migrations" / "20261221_blogger_only_video_reclassification.sql").read_text(encoding="utf-8")

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript(schema)

db.execute(
    "INSERT INTO users(id,google_sub,email,display_name) VALUES(?,?,?,?)",
    ("fixture-user", "fixture-google-sub", "fixture@example.invalid", "Fixture"),
)
db.execute(
    "INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)",
    ("fixture-blog", "fixture-user", "Fixture blog", "https://fixture.blogspot.com/", "AUTHOR"),
)

fixtures = [
    ("third-party-youtube", 1, '<iframe src="https://www.youtube.com/embed/example"></iframe>', 0),
    ("third-party-vimeo", 1, '<iframe src="https://player.vimeo.com/video/123"></iframe>', 0),
    ("generic-mp4", 1, '<video src="https://cdn.example.invalid/clip.mp4"></video>', 0),
    ("blogger-native-object", 0, '<object class="BLOG_video_class" contentid="legacy-id"></object>', 1),
    ("blogger-native-iframe", 0, '<iframe class="b-hbp-video" data-contentid="legacy-id"></iframe>', 1),
    ("blogger-native-token", 0, '<iframe src="https://www.blogger.com/video.g?token=opaque"></iframe>', 1),
    ("blogger-cdn-mp4", 0, '<video src="https://blogger.googleusercontent.com/video/clip.mp4"></video>', 1),
    ("blogger-bp-webm", 0, '<video src="https://bp.blogspot.com/video/clip.webm"></video>', 1),
    # Structured Blogger metadata may identify a video even when HTML has no URL.
    ("metadata-only-video", 1, '<p>Post with a structured Blogger video attachment</p>', 1),
    ("plain-text", 0, '<p>Ordinary text post</p>', 0),
]

for post_id, initial_flag, html, _expected in fixtures:
    post_key = f"https://fixture.blogspot.com/2026/12/{post_id}.html"
    db.execute(
        "INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id,title) VALUES(?,?,?,?,?)",
        (post_key, "fixture-user", "fixture-blog", post_id, post_id),
    )
    db.execute(
        """INSERT INTO blogger_public_posts
           (post_key,owner_id,blog_id,blogger_post_id,title,content_html,published_at,has_video)
           VALUES(?,?,?,?,?,?,?,?)""",
        (post_key, "fixture-user", "fixture-blog", post_id, post_id, html, "2026-12-21T00:00:00Z", initial_flag),
    )

owner_snapshot_before = db.execute(
    "SELECT post_key,owner_id,blog_id,blogger_post_id FROM blogger_post_owners ORDER BY post_key"
).fetchall()

db.executescript(migration)
db.executescript(migration)  # The repair must be safely repeatable.

actual = {
    row[0].rsplit("/", 1)[-1].removesuffix(".html"): row[1]
    for row in db.execute("SELECT post_key,has_video FROM blogger_public_posts")
}
expected = {post_id: expected_flag for post_id, _initial, _html, expected_flag in fixtures}
assert actual == expected, f"unexpected Blogger video classification: {actual!r}"

owner_snapshot_after = db.execute(
    "SELECT post_key,owner_id,blog_id,blogger_post_id FROM blogger_post_owners ORDER BY post_key"
).fetchall()
assert owner_snapshot_after == owner_snapshot_before, "video repair must not alter creator or Blogger post ownership"

print("PASS: Blogger-only reclassification, third-party false-positive cleanup, metadata-only preservation, idempotency and immutable ownership.")
