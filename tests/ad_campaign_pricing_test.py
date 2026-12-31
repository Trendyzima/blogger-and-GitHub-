import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = [
    ROOT / "worker/migrations/20261230_creator_economy_foundation.sql",
    ROOT / "worker/migrations/20261230_advertising_engine_foundation.sql",
    ROOT / "worker/migrations/20261231_ad_campaign_pricing.sql",
]


class AdCampaignPricingTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text())
        for migration in MIGRATIONS:
            self.db.executescript(migration.read_text())
        self.db.executemany(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,1,?)",
            [
                ("advertiser", "google-advertiser", "advertiser@example.test", "Advertiser"),
                ("moderator", "google-moderator", "moderator@example.test", "Moderator"),
            ],
        )
        self.db.execute(
            "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,status,verification_policy_version,verified_at) "
            "VALUES('adv-1','advertiser','Advertiser Limited','Advertiser','active','ads-policy-v1',CURRENT_TIMESTAMP)"
        )

    def tearDown(self):
        self.db.close()

    def add_campaign(self, campaign_id="camp-1", status="draft"):
        self.db.execute(
            "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status) "
            "VALUES(?,?,?,?,?,?,?,?,?)",
            (campaign_id, "adv-1", "Campaign", "reach", "CPM", "KES", 50000, 20000, status),
        )

    def set_price(self, campaign_id="camp-1", rate=125):
        self.db.execute(
            "INSERT INTO ad_campaign_pricing(campaign_id,unit_rate_minor) VALUES(?,?)",
            (campaign_id, rate),
        )

    def test_campaign_cannot_enter_review_without_pricing(self):
        self.add_campaign()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_campaigns SET status='pending_review' WHERE id='camp-1'")

    def test_campaign_cannot_be_inserted_directly_as_approved_without_pricing(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.add_campaign("camp-approved", "approved")

    def test_campaign_can_be_submitted_after_positive_price_is_set(self):
        self.add_campaign()
        self.set_price()
        self.db.execute("UPDATE ad_campaigns SET status='pending_review' WHERE id='camp-1'")
        self.assertEqual(
            self.db.execute("SELECT unit_rate_minor FROM ad_campaign_pricing WHERE campaign_id='camp-1'").fetchone()[0],
            125,
        )

    def test_campaign_price_must_be_positive_and_bounded(self):
        self.add_campaign()
        for rate in (0, -1, 1000000001):
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute(
                    "INSERT INTO ad_campaign_pricing(campaign_id,unit_rate_minor) VALUES('camp-1',?)",
                    (rate,),
                )

    def test_campaign_price_is_immutable_after_submission(self):
        self.add_campaign()
        self.set_price()
        self.db.execute("UPDATE ad_campaigns SET status='pending_review' WHERE id='camp-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_campaign_pricing SET unit_rate_minor=200 WHERE campaign_id='camp-1'")

    def test_draft_or_rejected_campaign_price_can_be_updated(self):
        self.add_campaign()
        self.set_price()
        self.db.execute("UPDATE ad_campaign_pricing SET unit_rate_minor=200 WHERE campaign_id='camp-1'")
        self.assertEqual(
            self.db.execute("SELECT unit_rate_minor FROM ad_campaign_pricing WHERE campaign_id='camp-1'").fetchone()[0],
            200,
        )

    def test_campaign_price_cannot_be_deleted(self):
        self.add_campaign()
        self.set_price()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM ad_campaign_pricing WHERE campaign_id='camp-1'")

    def test_pricing_migration_is_repeatable(self):
        self.db.executescript(MIGRATIONS[-1].read_text())
        count = self.db.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('ad_campaign_insert_requires_pricing','ad_campaign_status_requires_pricing','ad_campaign_pricing_immutable_after_submission','ad_campaign_pricing_no_delete')"
        ).fetchone()[0]
        self.assertEqual(count, 4)


if __name__ == "__main__":
    unittest.main()
