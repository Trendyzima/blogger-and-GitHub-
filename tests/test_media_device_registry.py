import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class MediaDeviceRegistryMigrationTests(unittest.TestCase):
    def test_migration_is_repeatable_and_stores_only_public_keys(self):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("CREATE TABLE users(id TEXT PRIMARY KEY)")
        db.execute("INSERT INTO users(id) VALUES('member-1')")
        migration = (ROOT / "worker/migrations/20261210_testagram_media_devices.sql").read_text()
        db.executescript(migration)
        db.executescript(migration)
        columns = {row[1] for row in db.execute("PRAGMA table_info(testagram_media_devices)")}
        self.assertIn("public_key_jwk", columns)
        self.assertIn("key_fingerprint", columns)
        self.assertNotIn("private_key", columns)
        self.assertNotIn("content_key", columns)
        device = "tgd_" + "A" * 24
        db.execute("INSERT INTO testagram_media_devices(id,user_id,device_id,public_key_jwk,key_fingerprint) VALUES(?,?,?,?,?)",
                   ("row-1", "member-1", device, "{}", "fingerprint"))
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO testagram_media_devices(id,user_id,device_id,public_key_jwk,key_fingerprint) VALUES(?,?,?,?,?)",
                       ("row-2", "member-1", device, "{}", "fingerprint"))
        db.execute("UPDATE testagram_media_devices SET status='revoked' WHERE user_id=? AND device_id=?", ("member-1", device))
        self.assertEqual(db.execute("SELECT status FROM testagram_media_devices").fetchone()[0], "revoked")

    def test_worker_routes_and_deployment_apply_registry_migration(self):
        worker = (ROOT / "worker/index.ts").read_text()
        workflow = (ROOT / ".github/workflows/deploy-worker.yml").read_text()
        self.assertIn('p==="/api/media/devices"&&r.method==="POST"', worker)
        self.assertIn('p==="/api/media/devices"&&r.method==="GET"', worker)
        self.assertIn('p==="/api/media/devices"&&r.method==="DELETE"', worker)
        self.assertIn("normalizeMediaDevicePublicKey", worker)
        self.assertIn("20261210_testagram_media_devices.sql", workflow)

if __name__ == "__main__":
    unittest.main()

