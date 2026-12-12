import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class LocalFederatedEngagementTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        cls.federation = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        cls.schema = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")
        cls.deploy = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")

    def extract_query(self, prefix):
        marker = 'e.DB.prepare("' + prefix
        start = self.worker.index(marker)
        end = self.worker.index('").bind(keyJson)', start)
        return self.worker[start + len('e.DB.prepare("'):end]

    def setUp(self):
        import sqlite3

        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE federation_local_objects (
                object_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                post_key TEXT NOT NULL,
                canonical_url TEXT NOT NULL
            );
            CREATE TABLE federation_remote_likes (
                object_id TEXT NOT NULL,
                actor_url TEXT NOT NULL,
                activity_id TEXT NOT NULL,
                PRIMARY KEY(object_id,actor_url)
            );
            CREATE TABLE federation_remote_local_announces (
                activity_id TEXT PRIMARY KEY,
                actor_url TEXT NOT NULL,
                object_id TEXT NOT NULL,
                UNIQUE(actor_url,object_id)
            );
            CREATE TABLE federation_remote_blocks (
                local_user_id TEXT NOT NULL,
                actor_url TEXT NOT NULL,
                PRIMARY KEY(local_user_id,actor_url)
            );
        """)
        self.db.executemany(
            "INSERT INTO federation_local_objects(object_id,user_id,post_key,canonical_url) VALUES(?,?,?,?)",
            [
                ("object-a", "owner-a", "post-a", "https://testagram.site/ap/objects/a"),
                ("object-b", "owner-a", "post-b", "https://testagram.site/ap/objects/b"),
            ],
        )

    def tearDown(self):
        self.db.close()

    def test_remote_likes_on_local_blogger_posts_are_included_and_blocked_actors_excluded(self):
        self.db.executemany(
            "INSERT INTO federation_remote_likes(object_id,actor_url,activity_id) VALUES(?,?,?)",
            [
                ("object-a", "https://remote.example/users/one", "like-a1"),
                ("object-a", "https://remote.example/users/two", "like-a2"),
                ("object-a", "https://remote.example/users/blocked", "like-a3"),
                ("object-b", "https://remote.example/users/one", "like-b1"),
            ],
        )
        self.db.execute(
            "INSERT INTO federation_remote_blocks(local_user_id,actor_url) VALUES(?,?)",
            ("owner-a", "https://remote.example/users/blocked"),
        )
        sql = self.extract_query("SELECT local.post_key,COUNT(*) AS count FROM federation_remote_likes")
        rows = self.db.execute(sql, (json.dumps(["post-a", "post-b"]),)).fetchall()
        self.assertEqual(dict(rows), {"post-a": 2, "post-b": 1})

    def test_remote_boosts_on_local_blogger_posts_are_counted_once_per_actor(self):
        self.db.executemany(
            "INSERT OR IGNORE INTO federation_remote_local_announces(activity_id,actor_url,object_id) VALUES(?,?,?)",
            [
                ("announce-a1", "https://remote.example/users/one", "object-a"),
                ("announce-a2", "https://remote.example/users/two", "object-a"),
                ("announce-a3", "https://remote.example/users/one", "object-a"),
                ("announce-b1", "https://remote.example/users/one", "object-b"),
            ],
        )
        self.db.execute(
            "INSERT INTO federation_remote_blocks(local_user_id,actor_url) VALUES(?,?)",
            ("owner-a", "https://remote.example/users/two"),
        )
        sql = self.extract_query("SELECT local.post_key,COUNT(*) AS count FROM federation_remote_local_announces")
        rows = self.db.execute(sql, (json.dumps(["post-a", "post-b"]),)).fetchall()
        self.assertEqual(dict(rows), {"post-a": 1, "post-b": 1})

    def test_remote_activity_is_merged_with_local_action_totals(self):
        self.assertIn("federatedLikes.results||[]", self.worker)
        self.assertIn("federatedAnnounces.results||[]", self.worker)
        self.assertIn("reactionCounts[row.post_key]=(reactionCounts[row.post_key]||0)+Number(row.count||0)", self.worker)
        self.assertIn("repostCounts[row.post_key]=(repostCounts[row.post_key]||0)+Number(row.count||0)", self.worker)

    def test_inbox_persists_and_undoes_remote_boosts_of_local_posts(self):
        self.assertIn("INSERT OR IGNORE INTO federation_remote_local_announces", self.federation)
        self.assertIn("DELETE FROM federation_remote_local_announces", self.federation)
        self.assertIn("invalidateFeedEngagementCounts?.([localObject.post_key])", self.federation)
        self.assertIn("invalidateFeedEngagementCounts:(postKeys)=>invalidateFeedEngagementCounts(e,postKeys)", self.worker)
        self.assertEqual(self.worker.count("invalidateFeedEngagementCounts:(postKeys)=>invalidateFeedEngagementCounts(e,postKeys)"), 2)
        like_start = self.federation.index("const savedLike =")
        like_invalidate = self.federation.index("if(localObject.local_post)await services.invalidateFeedEngagementCounts?.([localObject.post_key]);", like_start)
        like_notify = self.federation.index('await services.notify(localObject.user_id,null,"like",localObject.object_id);', like_start)
        announce_start = self.federation.index('const saved=await env.DB.prepare("INSERT OR IGNORE INTO federation_remote_local_announces')
        announce_invalidate = self.federation.index('await services.invalidateFeedEngagementCounts?.([localObject.post_key]);', announce_start)
        announce_notify = self.federation.index('await services.notify(localObject.user_id,null,"repost",localObject.object_id);', announce_start)
        self.assertLess(like_invalidate, like_notify)
        self.assertLess(announce_invalidate, announce_notify)

    def test_local_boost_storage_is_part_of_schema_and_release_validation(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS federation_remote_local_announces", self.schema)
        self.assertIn("REFERENCES federation_local_objects(object_id) ON DELETE CASCADE", self.schema)
        self.assertIn("UNIQUE(actor_url,object_id)", self.schema)
        self.assertIn("federation_remote_local_announces", self.deploy)
        self.assertIn("DELETE FROM federation_remote_likes WHERE object_id IN (SELECT object_id FROM federation_local_objects WHERE user_id=? UNION SELECT object_id FROM federation_local_replies WHERE user_id=?)", self.federation)
        self.assertIn("invalidateFeedEngagementCounts?.((localPostKeys.results||[]).map(row=>row.post_key))", self.federation)
        self.assertIn("reconcilePrivateFederationAccounts(e,postKeys=>invalidateFeedEngagementCounts(e,postKeys))", self.worker)


if __name__ == "__main__":
    unittest.main()
