import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = ROOT / "worker" / "schema.sql"
MIGRATION = ROOT / "worker" / "migrations" / "20261208_recursive_social_comment_replies.sql"
MEDIA_MIGRATION = ROOT / "worker" / "migrations" / "20261212_social_comment_reply_media.sql"


class SocialConversationSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript(SCHEMA.read_text())
        self.db.executemany(
            "INSERT INTO users(id,google_sub,email,display_name) VALUES(?,?,?,?)",
            [
                ("u1", "g1", "one@example.test", "One"),
                ("u2", "g2", "two@example.test", "Two"),
                ("u3", "g3", "three@example.test", "Three"),
            ],
        )
        self.db.executemany(
            "INSERT INTO social_comments(id,user_id,post_key,body) VALUES(?,?,?,?)",
            [
                ("c1", "u1", "post:one", "Root one"),
                ("c2", "u2", "post:two", "Root two"),
            ],
        )

    def tearDown(self):
        self.db.close()

    def add_reply(self, reply_id, root_id="c1", parent_id=None, user_id="u2", created_at=None):
        self.db.execute(
            "INSERT INTO social_comment_replies(id,parent_comment_id,parent_reply_id,user_id,body,created_at) VALUES(?,?,?,?,?,COALESCE(?,CURRENT_TIMESTAMP))",
            (reply_id, root_id, parent_id, user_id, reply_id, created_at),
        )

    def test_four_level_thread_and_recursive_root_count(self):
        self.add_reply("r1")
        self.add_reply("r2", parent_id="r1", user_id="u3")
        self.add_reply("r3", parent_id="r2", user_id="u1")
        self.add_reply("r4", parent_id="r3", user_id="u2")
        row = self.db.execute(
            """
            WITH RECURSIVE reply_tree(root_id,id) AS (
              SELECT parent_comment_id,id FROM social_comment_replies
              WHERE parent_comment_id='c1' AND parent_reply_id IS NULL AND status='visible'
              UNION ALL
              SELECT child.parent_comment_id,child.id
              FROM social_comment_replies child
              JOIN reply_tree tree ON child.parent_reply_id=tree.id
              WHERE child.status='visible'
            )
            SELECT
              (SELECT COUNT(*) FROM reply_tree WHERE root_id='c1') AS total,
              (SELECT COUNT(*) FROM social_comment_replies
               WHERE parent_comment_id='c1' AND parent_reply_id IS NULL AND status='visible') AS direct
            """
        ).fetchone()
        self.assertEqual(row["total"], 4)
        self.assertEqual(row["direct"], 1)

    def test_reply_parent_must_belong_to_same_root_comment(self):
        self.add_reply("r1", root_id="c1")
        with self.assertRaises(sqlite3.IntegrityError):
            self.add_reply("cross-root", root_id="c2", parent_id="r1")

    def test_self_parent_is_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.add_reply("self", parent_id="self")

    def test_recursive_delete_query_finds_entire_descendant_tree(self):
        self.add_reply("r1")
        self.add_reply("r2", parent_id="r1")
        self.add_reply("r3", parent_id="r2")
        self.add_reply("r4", parent_id="r1")
        count = self.db.execute(
            """
            WITH RECURSIVE tree(id) AS (
              SELECT id FROM social_comment_replies WHERE id=? AND status='visible'
              UNION ALL
              SELECT child.id FROM social_comment_replies child
              JOIN tree parent ON child.parent_reply_id=parent.id
              WHERE child.status='visible'
            )
            SELECT COUNT(*) FROM tree
            """,
            ("r1",),
        ).fetchone()[0]
        self.assertEqual(count, 4)

    def test_direct_reply_keyset_pagination_is_stable(self):
        self.add_reply("r1", created_at="2026-12-08 10:00:00")
        self.add_reply("r2", created_at="2026-12-08 10:01:00")
        self.add_reply("r3", created_at="2026-12-08 10:02:00")
        rows = self.db.execute(
            """
            SELECT id,created_at FROM social_comment_replies
            WHERE parent_comment_id=? AND parent_reply_id IS NULL AND status='visible'
              AND (created_at>? OR (created_at=? AND id>?))
            ORDER BY created_at ASC,id ASC LIMIT 10
            """,
            ("c1", "2026-12-08 10:00:00", "2026-12-08 10:00:00", "r1"),
        ).fetchall()
        self.assertEqual([row["id"] for row in rows], ["r2", "r3"])

    def test_recursive_indexes_and_parent_integrity_triggers_exist(self):
        indexes = {row[0] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        triggers = {row[0] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type='trigger'")}
        self.assertIn("idx_social_comment_replies_parent_recursive", indexes)
        self.assertIn("idx_social_comment_replies_parent_reply", indexes)
        self.assertIn("idx_saved_posts_post", indexes)
        tables = {row[0] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertIn("feed_engagement_versions", tables)
        self.assertIn("social_comment_replies_parent_root_insert", triggers)
        self.assertIn("social_comment_replies_parent_root_update", triggers)

    def test_reply_media_and_reaction_migration_is_idempotent(self):
        migration = MEDIA_MIGRATION.read_text()
        self.db.executescript(migration)
        self.db.executescript(migration)
        tables = {row[0] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertIn("social_comment_reply_media", tables)
        self.assertIn("social_comment_reply_reactions", tables)
        indexes = {row[0] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        self.assertIn("idx_social_comment_reply_reactions_reply", indexes)

    def test_reply_reactions_are_unique_per_member_changeable_and_cascade(self):
        self.add_reply("reaction-target")
        self.db.execute(
            "INSERT INTO social_comment_reply_reactions(reply_id,user_id,reaction) VALUES(?,?,?)",
            ("reaction-target", "u1", "heart"),
        )
        self.db.execute(
            "INSERT INTO social_comment_reply_reactions(reply_id,user_id,reaction) VALUES(?,?,?) "
            "ON CONFLICT(reply_id,user_id) DO UPDATE SET reaction=excluded.reaction,updated_at=CURRENT_TIMESTAMP",
            ("reaction-target", "u1", "fire"),
        )
        self.db.execute(
            "INSERT INTO social_comment_reply_reactions(reply_id,user_id,reaction) VALUES(?,?,?)",
            ("reaction-target", "u2", "laugh"),
        )
        rows = self.db.execute(
            "SELECT reaction,COUNT(*) AS count FROM social_comment_reply_reactions "
            "WHERE reply_id=? GROUP BY reaction ORDER BY reaction",
            ("reaction-target",),
        ).fetchall()
        self.assertEqual({row["reaction"]: row["count"] for row in rows}, {"fire": 1, "laugh": 1})
        self.db.execute("DELETE FROM social_comment_replies WHERE id=?", ("reaction-target",))
        remaining = self.db.execute(
            "SELECT COUNT(*) FROM social_comment_reply_reactions WHERE reply_id=?",
            ("reaction-target",),
        ).fetchone()[0]
        self.assertEqual(remaining, 0)

    def test_feed_engagement_versions_increment_for_cache_invalidation(self):
        self.db.execute("INSERT INTO feed_engagement_versions(post_key,version) VALUES('post:one',1)")
        self.db.execute("INSERT INTO feed_engagement_versions(post_key,version) VALUES('post:one',1) ON CONFLICT(post_key) DO UPDATE SET version=version+1,updated_at=CURRENT_TIMESTAMP")
        version = self.db.execute("SELECT version FROM feed_engagement_versions WHERE post_key='post:one'").fetchone()[0]
        self.assertEqual(version, 2)

    def test_upgrade_migration_adds_parent_pointer_to_existing_database(self):
        legacy = sqlite3.connect(":memory:")
        legacy.execute("PRAGMA foreign_keys=ON")
        legacy.executescript(
            """
            CREATE TABLE users(id TEXT PRIMARY KEY,google_sub TEXT NOT NULL UNIQUE,email TEXT NOT NULL,display_name TEXT NOT NULL);
            CREATE TABLE social_comments(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),post_key TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'visible',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
            CREATE TABLE social_comment_replies(
              id TEXT PRIMARY KEY,
              parent_comment_id TEXT NOT NULL REFERENCES social_comments(id) ON DELETE CASCADE,
              user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
              status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden','deleted')),
              created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            """
        )
        legacy.executescript(MIGRATION.read_text())
        columns = {row[1] for row in legacy.execute("PRAGMA table_info(social_comment_replies)")}
        indexes = {row[0] for row in legacy.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        self.assertIn("parent_reply_id", columns)
        self.assertIn("idx_social_comment_replies_parent_reply", indexes)
        legacy.close()

    def test_upgrade_migration_can_bootstrap_a_new_database(self):
        fresh = sqlite3.connect(":memory:")
        fresh.execute("PRAGMA foreign_keys=ON")
        fresh.executescript(
            """
            CREATE TABLE users(id TEXT PRIMARY KEY,google_sub TEXT NOT NULL UNIQUE,email TEXT NOT NULL,display_name TEXT NOT NULL);
            CREATE TABLE social_comments(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),post_key TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'visible',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
            """
        )
        fresh.executescript(MIGRATION.read_text())
        columns = {row[1] for row in fresh.execute("PRAGMA table_info(social_comment_replies)")}
        self.assertIn("parent_reply_id", columns)
        fresh.close()


if __name__ == "__main__":
    unittest.main()
