import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")

RESERVE_SQL = """
INSERT INTO federation_domain_delivery_attempts(domain, attempted_at)
SELECT ?, ?
WHERE (
  SELECT COUNT(*)
  FROM federation_domain_delivery_attempts
  WHERE domain = ? AND attempted_at > ?
) < 5
"""


class FederationDeliveryWindowTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(SCHEMA)

    def tearDown(self):
        self.db.close()

    def reserve(self, domain, now):
        result = self.db.execute(
            RESERVE_SQL, (domain, now, domain, now - 60)
        )
        if result.rowcount == 1:
            return True, now
        oldest = self.db.execute(
            """
            SELECT MIN(attempted_at)
            FROM federation_domain_delivery_attempts
            WHERE domain = ? AND attempted_at > ?
            """,
            (domain, now - 60),
        ).fetchone()[0]
        return False, max(now + 1, (oldest if oldest is not None else now) + 60)

    def test_sixth_attempt_is_blocked_across_fixed_minute_boundary(self):
        for _ in range(5):
            self.assertTrue(self.reserve("mastodon.example", 59)[0])
        allowed, retry_at = self.reserve("mastodon.example", 60)
        self.assertFalse(allowed)
        self.assertEqual(retry_at, 119)
        self.assertFalse(self.reserve("mastodon.example", 118)[0])
        self.assertTrue(self.reserve("mastodon.example", 119)[0])

    def test_old_attempts_expire_individually(self):
        for timestamp in (0, 10, 20, 30, 40):
            self.assertTrue(self.reserve("social.example", timestamp)[0])
        self.assertTrue(self.reserve("social.example", 61)[0])

    def test_remote_domains_have_independent_budgets(self):
        for _ in range(5):
            self.assertTrue(self.reserve("one.example", 100)[0])
        self.assertFalse(self.reserve("one.example", 100)[0])
        self.assertTrue(self.reserve("two.example", 100)[0])

    def test_schema_has_indexed_attempt_ledger(self):
        tables = {
            row[0]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        indexes = {
            row[0]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertIn("federation_domain_delivery_attempts", tables)
        self.assertIn(
            "idx_federation_domain_delivery_attempts_domain_time", indexes
        )
        self.assertIn("idx_federation_domain_delivery_attempts_time", indexes)


if __name__ == "__main__":
    unittest.main()
