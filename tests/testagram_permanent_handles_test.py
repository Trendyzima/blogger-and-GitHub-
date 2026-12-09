import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker/migrations/20261210_testagram_permanent_handles.sql"


class TestagramPermanentHandleTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("usr_alice", "google-alice", "alice@example.test", 1, "Alice"),
        )
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("usr_bob", "google-bob", "bob@example.test", 1, "Bob"),
        )
        self.db.execute(
            "INSERT INTO social_profiles(user_id,blogger_profile_url,username,bio) VALUES(?,?,?,?)",
            ("usr_alice", "https://www.blogger.com/profile/12345", "alice_creator", "Existing profile"),
        )
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_migration_preserves_valid_existing_handle_and_backfills_google_only_user(self):
        alice = self.db.execute(
            "SELECT handle,bio FROM testagram_profiles WHERE user_id='usr_alice'"
        ).fetchone()
        bob = self.db.execute(
            "SELECT handle,bio FROM testagram_profiles WHERE user_id='usr_bob'"
        ).fetchone()
        self.assertEqual(alice, ("alice_creator", "Existing profile"))
        self.assertRegex(bob[0], r"^member_[a-z0-9]{16}$")
        self.assertEqual(bob[1], "")

    def test_unified_member_profile_view_does_not_require_a_blogger_profile(self):
        rows = self.db.execute(
            "SELECT user_id,username,blogger_profile_url FROM testagram_member_profiles ORDER BY user_id"
        ).fetchall()
        self.assertEqual(rows[0], ("usr_alice", "alice_creator", "https://www.blogger.com/profile/12345"))
        self.assertEqual(rows[1][0], "usr_bob")
        self.assertRegex(rows[1][1], r"^member_[a-z0-9]{16}$")
        self.assertIsNone(rows[1][2])

    def test_handles_are_case_insensitively_unique_and_constrained(self):
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)",
            ("usr_charlie", "google-charlie", "charlie@example.test", 1, "Charlie"),
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO testagram_profiles(user_id,handle) VALUES(?,?)",
                ("usr_charlie", "ALICE_CREATOR"),
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE testagram_profiles SET handle='bad handle' WHERE user_id='usr_bob'"
            )
        self.db.execute(
            "UPDATE testagram_profiles SET handle='alice_2' WHERE user_id='usr_bob'"
        )
        self.assertEqual(
            self.db.execute("SELECT handle FROM testagram_profiles WHERE user_id='usr_bob'").fetchone()[0],
            "alice_2",
        )

    def test_worker_uses_handle_first_identity_for_login_profile_and_discovery(self):
        worker = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
        self.assertIn("async function ensureTestagramProfile", worker)
        self.assertIn("await ensureTestagramProfile(e,id)", worker)
        self.assertIn("await ensureTestagramProfile(e,me.id)", worker)
        self.assertIn("FROM testagram_profiles WHERE handle=? COLLATE NOCASE", worker)
        self.assertIn("FROM testagram_member_profiles p JOIN users u", worker)
        self.assertIn("LEFT JOIN testagram_member_profiles p ON p.user_id=u.id", worker)
        self.assertIn("INSERT INTO testagram_profiles(user_id,handle,bio)", worker)
        self.assertIn("if(b.bloggerProfileUrl?.trim())", worker)

    def test_frontend_allows_profile_creation_before_blogger_connection(self):
        frontend = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
        self.assertIn("Permanent Testagram handle", frontend)
        self.assertIn("Optional. Connect Blogger separately", frontend)
        self.assertIn("disabled={profileBusy||profileUsername.trim().length<3}", frontend)
        self.assertNotIn('placeholder="https://www.blogger.com/profile/…" required', frontend)

    def test_deployment_applies_and_verifies_permanent_handles(self):
        workflow = (ROOT / ".github/workflows/deploy-worker.yml").read_text(encoding="utf-8")
        self.assertIn("worker/migrations/20261210_testagram_permanent_handles.sql", workflow)
        self.assertIn("testagram_profiles", workflow)
        self.assertIn("missing_testagram_handles", workflow)


if __name__ == "__main__":
    unittest.main()
