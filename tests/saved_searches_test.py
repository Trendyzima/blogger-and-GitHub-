import sqlite3
import unittest
from pathlib import Path

MIGRATION = Path(__file__).resolve().parents[1] / "worker" / "migrations" / "20261214_saved_searches.sql"


class SavedSearchPersistenceTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE users (id TEXT PRIMARY KEY)")
        self.db.executemany("INSERT INTO users(id) VALUES (?)", [("alice",), ("bob",)])
        self.db.executescript(MIGRATION.read_text())

    def tearDown(self):
        self.db.close()

    def test_queries_are_unique_per_owner_and_upsert_updates_name(self):
        self.db.execute(
            "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?)",
            ("s1", "alice", "Kenya tech", "from:alice #Kenya", "from:alice #kenya"),
        )
        self.db.execute(
            "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?) "
            "ON CONFLICT(user_id,query_key) DO UPDATE SET name=excluded.name,query=excluded.query,updated_at=CURRENT_TIMESTAMP",
            ("s2", "alice", "Kenya creators", "from:alice #KENYA", "from:alice #kenya"),
        )
        row = self.db.execute(
            "SELECT id,name,query FROM user_saved_searches WHERE user_id='alice'"
        ).fetchone()
        self.assertEqual(row, ("s1", "Kenya creators", "from:alice #KENYA"))

    def test_same_query_is_private_to_each_member(self):
        for user in ("alice", "bob"):
            self.db.execute(
                "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?)",
                (user + "-search", user, "My search", "#Kenya", "#kenya"),
            )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM user_saved_searches WHERE user_id='alice'").fetchone()[0], 1
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM user_saved_searches WHERE user_id='bob'").fetchone()[0], 1
        )

    def test_owner_scoped_delete_does_not_remove_another_members_search(self):
        self.db.execute(
            "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?)",
            ("alice-search", "alice", "My search", "#Kenya", "#kenya"),
        )
        self.db.execute(
            "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?)",
            ("bob-search", "bob", "My search", "#Kenya", "#kenya"),
        )
        self.db.execute("DELETE FROM user_saved_searches WHERE id=? AND user_id=?", ("bob-search", "alice"))
        self.assertIsNotNone(self.db.execute("SELECT id FROM user_saved_searches WHERE id='bob-search'").fetchone())

    def test_user_deletion_cascades_saved_searches(self):
        self.db.execute(
            "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?)",
            ("alice-search", "alice", "My search", "#Kenya", "#kenya"),
        )
        self.db.execute("DELETE FROM users WHERE id='alice'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM user_saved_searches").fetchone()[0], 0)

    def test_constraints_bound_names_and_queries(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?)",
                ("bad", "alice", "", "#Kenya", "#kenya"),
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO user_saved_searches(id,user_id,name,query,query_key) VALUES(?,?,?,?,?)",
                ("bad2", "alice", "Bad query", "x", "x"),
            )


if __name__ == "__main__":
    unittest.main()
