import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
INSERT_QUOTE = "INSERT INTO quote_posts(quote_post_key,quoted_by,original_post_key,original_title,original_author) VALUES(?,?,?,?,?)"

class QuotePostsSchemaTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)", ("quote-owner", "quote-owner-sub", "owner@quotes.testagram.site", 1, "Quote Owner"))
        self.db.execute("INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)", ("12345678901", "quote-owner", "Quote Blog", "https://quotes.blogspot.com", "owner"))
        self.db.executemany("INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id,title) VALUES(?,?,?,?,?)", [
            ("https://quotes.blogspot.com/2026/12/source.html", "quote-owner", "12345678901", "source-id", "Source post"),
            ("https://quotes.blogspot.com/2026/12/quote.html", "quote-owner", "12345678901", "quote-id", "My quote"),
        ])

    def tearDown(self):
        self.db.close()

    def test_quote_relationship_persists_author_and_is_indexed_by_original_post(self):
        self.db.execute(INSERT_QUOTE, (
            "https://quotes.blogspot.com/2026/12/quote.html",
            "quote-owner",
            "https://remote.example/posts/123",
            "A remote post worth discussing",
            "Remote author",
        ))
        row = self.db.execute("SELECT original_post_key,original_title,original_author FROM quote_posts WHERE quote_post_key=?", (
            "https://quotes.blogspot.com/2026/12/quote.html",
        )).fetchone()
        self.assertEqual(row, ("https://remote.example/posts/123", "A remote post worth discussing", "Remote author"))
        plan = " ".join(str(item[3]) for item in self.db.execute(
            "EXPLAIN QUERY PLAN SELECT quote_post_key FROM quote_posts WHERE original_post_key=? ORDER BY created_at DESC",
            ("https://remote.example/posts/123",),
        ))
        self.assertIn("idx_quote_posts_original", plan)

    def test_quote_relationship_rejects_self_reference_and_duplicate_quote_key(self):
        key = "https://quotes.blogspot.com/2026/12/quote.html"
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(INSERT_QUOTE, (key, "quote-owner", key, "Self quote", "Quote Owner"))
        self.db.execute(INSERT_QUOTE, (key, "quote-owner", "https://remote.example/posts/123", "Original", "Remote author"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(INSERT_QUOTE, (key, "quote-owner", "https://remote.example/posts/456", "Second relation", "Remote author"))

    def test_deleting_canonical_blogger_post_removes_its_quote_edge(self):
        key = "https://quotes.blogspot.com/2026/12/quote.html"
        self.db.execute(INSERT_QUOTE, (key, "quote-owner", "https://remote.example/posts/123", "Original", "Remote author"))
        self.db.execute("DELETE FROM blogger_post_owners WHERE post_key=?", (key,))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM quote_posts WHERE quote_post_key=?", (key,)).fetchone()[0], 0)

    def test_worker_persists_quote_relation_with_publish_ledger_and_hides_private_blocked_authors(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        publishing = (ROOT / "worker/publishing.ts").read_text(encoding="utf-8")
        self.assertIn("INSERT INTO quote_posts", worker)
        self.assertIn('if(p==="/api/quotes"&&r.method==="GET")', worker)
        self.assertIn("member_profile_controls", worker)
        self.assertIn("user_blocks", worker)
        self.assertIn("quoteOf?: string", publishing)
        self.assertIn("Quoted post must have a valid HTTP or HTTPS URL", publishing)
        self.assertIn("quoteOfTitle", publishing)
        self.assertIn("quoteOfAuthor", publishing)
        self.assertIn("original_author", worker)
        main = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
        self.assertIn("Quote posts must be published through Testagram", main)
        self.assertIn("setDraftType(\"post\")", main)
        self.assertIn("quoteOfAuthor:quotedPost.author", main)

if __name__ == "__main__":
    unittest.main()
