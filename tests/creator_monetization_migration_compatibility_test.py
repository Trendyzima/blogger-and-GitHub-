import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOUNDATION = ROOT / "worker/migrations/20261230_creator_economy_foundation.sql"
CATALOGUE = ROOT / "worker/migrations/20261230_creator_monetization_catalogue.sql"
EXPECTED_SETTINGS_COLUMNS = {
    "creator_id", "terms_version", "terms_accepted_at", "enabled",
    "ads_enabled", "tips_enabled", "memberships_enabled", "gifts_enabled",
    "brand_deals_enabled", "affiliate_enabled", "updated_at",
}

class CreatorMonetizationMigrationCompatibilityTests(unittest.TestCase):
    def test_both_migration_orders_produce_the_same_complete_settings_table(self):
        for order in ((FOUNDATION, CATALOGUE), (CATALOGUE, FOUNDATION)):
            with self.subTest(order=[path.name for path in order]):
                db = sqlite3.connect(":memory:")
                try:
                    db.execute("PRAGMA foreign_keys=ON")
                    db.executescript((ROOT / "worker/schema.sql").read_text())
                    db.execute(
                        "INSERT INTO users(id,google_sub,email,email_verified,display_name) "
                        "VALUES('existing','google-existing','existing@example.test',1,'Existing member')"
                    )
                    for migration in order:
                        db.executescript(migration.read_text())

                    columns = {
                        row[1] for row in db.execute("PRAGMA table_info(creator_monetization_settings)")
                    }
                    self.assertTrue(EXPECTED_SETTINGS_COLUMNS.issubset(columns))
                    self.assertEqual(
                        db.execute(
                            "SELECT terms_version,terms_accepted_at,enabled,ads_enabled,tips_enabled,"
                            "memberships_enabled,gifts_enabled,brand_deals_enabled,affiliate_enabled "
                            "FROM creator_monetization_settings WHERE creator_id='existing'"
                        ).fetchone(),
                        None,
                        "existing members must not be enrolled or have preferences created by migration",
                    )
                    db.execute(
                        "INSERT INTO creator_monetization_settings(creator_id) VALUES('existing')"
                    )
                    self.assertEqual(
                        db.execute(
                            "SELECT terms_version,terms_accepted_at,enabled,ads_enabled,tips_enabled,"
                            "memberships_enabled,gifts_enabled,brand_deals_enabled,affiliate_enabled "
                            "FROM creator_monetization_settings WHERE creator_id='existing'"
                        ).fetchone(),
                        ("", None, 0, 0, 0, 0, 0, 0, 0),
                        "all monetization products must remain disabled until explicit creator action",
                    )
                    for migration in reversed(order):
                        db.executescript(migration.read_text())
                    self.assertEqual(
                        db.execute("SELECT display_name FROM users WHERE id='existing'").fetchone(),
                        ("Existing member",),
                        "idempotent reapplication must preserve existing account data",
                    )
                finally:
                    db.close()

if __name__ == "__main__":
    unittest.main()
