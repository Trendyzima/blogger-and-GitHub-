import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

class ProfileLinksSchemaTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)", ("profile-owner", "profile-owner-sub", "owner@testagram.site", 1, "Profile Owner"))

    def tearDown(self):
        self.db.close()

    def test_profile_links_keep_order_and_enforce_unique_urls_and_positions(self):
        self.db.executemany("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", [
            ("link-one", "profile-owner", "Portfolio", "https://example.com/portfolio", 0),
            ("link-two", "profile-owner", "Channel", "https://example.com/channel", 1),
        ])
        self.assertEqual(self.db.execute("SELECT label FROM member_profile_links WHERE user_id=? ORDER BY position", ("profile-owner",)).fetchall(), [("Portfolio",), ("Channel",)])
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", ("link-dup-url", "profile-owner", "Duplicate", "https://example.com/portfolio", 2))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", ("link-dup-position", "profile-owner", "Duplicate", "https://example.net", 1))

    def test_profile_links_cascade_when_member_is_deleted(self):
        self.db.execute("INSERT INTO member_profile_links(id,user_id,label,url,position) VALUES(?,?,?,?,?)", ("link-cascade", "profile-owner", "Portfolio", "https://example.com", 0))
        self.db.execute("DELETE FROM users WHERE id=?", ("profile-owner",))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM member_profile_links").fetchone()[0], 0)

    def test_worker_exposes_authenticated_write_and_privacy_aware_read(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        self.assertIn('if(p==="/api/profile/links"&&r.method==="GET")', worker)
        self.assertIn('if(p==="/api/profile/links"&&r.method==="POST")', worker)
        self.assertIn('This profile is private', worker)
        self.assertIn('Add up to five profile links', worker)

if __name__ == "__main__":
    unittest.main()
