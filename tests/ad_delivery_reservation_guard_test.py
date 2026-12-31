import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = [
    ROOT / "worker/migrations/20261230_creator_economy_foundation.sql",
    ROOT / "worker/migrations/20261230_creator_monetization_catalogue.sql",
    ROOT / "worker/migrations/20261230_advertising_engine_foundation.sql",
    ROOT / "worker/migrations/20261231_advertiser_funding_requests.sql",
    ROOT / "worker/migrations/20261231_ad_campaign_budget_reservations.sql",
    ROOT / "worker/migrations/20261231_ad_campaign_pricing.sql",
    ROOT / "worker/migrations/20261231_ad_delivery_reservation_guard.sql",
]


class AdDeliveryReservationGuardTests(unittest.TestCase):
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
        self.db.execute(
            "INSERT INTO creator_economic_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) "
            "VALUES('clearing','provider','mpesa','payment_clearing','KES','debit')"
        )
        self.db.execute(
            "INSERT INTO creator_economic_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) "
            "VALUES('liability','advertiser','adv-1','advertiser_funds_liability','KES','credit')"
        )
        self.db.execute(
            "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key) "
            "VALUES('fund-journal','advertiser_funding','fund-event','advertiser_funding_confirmed','KES','funding-journal-key-0001')"
        )
        self.db.execute(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) "
            "VALUES('fund-debit','fund-journal','clearing','KES',100000,0)"
        )
        self.db.execute(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) "
            "VALUES('fund-credit','fund-journal','liability','KES',0,100000)"
        )
        self.db.execute("UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='fund-journal'")
        self.db.execute(
            "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status,policy_version,reviewed_by,reviewed_at) "
            "VALUES('camp-1','adv-1','Campaign','reach','CPM','KES',50000,20000,'draft','ads-policy-v1','moderator',CURRENT_TIMESTAMP)"
        )
        self.db.execute("INSERT INTO ad_campaign_pricing(campaign_id,unit_rate_minor) VALUES('camp-1',100)")
        self.db.execute("UPDATE ad_campaigns SET status='approved' WHERE id='camp-1'")
        self.db.execute(
            "INSERT INTO ad_campaign_budget_reservations(id,campaign_id,advertiser_id,amount_minor,currency,idempotency_key) "
            "VALUES('budget-1','camp-1','adv-1',50000,'KES','campaign-budget-reservation-1')"
        )
        self.db.execute(
            "INSERT INTO ad_creatives(id,campaign_id,format,headline,media_source,status,policy_version,reviewed_by,reviewed_at) "
            "VALUES('creative-1','camp-1','text','Approved text ad','advertiser_upload','approved','ads-policy-v1','moderator',CURRENT_TIMESTAMP)"
        )

    def tearDown(self):
        self.db.close()

    def test_active_placement_requires_approved_assets_and_reserved_budget(self):
        self.db.execute(
            "UPDATE ad_campaign_budget_reservations SET status='released',release_reason='test_release',released_at=CURRENT_TIMESTAMP WHERE campaign_id='camp-1'"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
                "VALUES('placement-no-budget','camp-1','creative-1','feed','active')"
            )
        self.db.execute(
            "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
            "VALUES('placement-1','camp-1','creative-1','feed','paused')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_placements SET status='active' WHERE id='placement-1'")
        self.db.execute(
            "UPDATE ad_campaign_budget_reservations SET status='reserved',release_reason='',released_at=NULL WHERE campaign_id='camp-1'"
        )
        self.db.execute("UPDATE ad_placements SET status='active' WHERE id='placement-1'")
        self.assertEqual(
            self.db.execute("SELECT status FROM ad_placements WHERE id='placement-1'").fetchone()[0],
            "active",
        )

    def test_releasing_budget_prevents_active_placement_and_reactivation(self):
        self.db.execute(
            "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
            "VALUES('placement-1','camp-1','creative-1','feed','paused')"
        )
        self.db.execute("UPDATE ad_placements SET status='active' WHERE id='placement-1'")
        self.db.execute(
            "UPDATE ad_campaign_budget_reservations SET status='released',release_reason='campaign_paused',released_at=CURRENT_TIMESTAMP WHERE campaign_id='camp-1'"
        )
        self.assertEqual(
            self.db.execute("SELECT status FROM ad_placements WHERE id='placement-1'").fetchone()[0],
            "paused",
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_placements SET status='active' WHERE id='placement-1'")

    def test_budget_guard_migration_is_repeatable(self):
        self.db.executescript(MIGRATIONS[-1].read_text())
        count = self.db.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('ad_placement_active_requires_reserved_budget','ad_placement_update_active_requires_reserved_budget','ad_campaign_budget_release_pauses_placements','ad_campaign_status_change_pauses_placements','ad_creative_status_change_pauses_placements','advertiser_status_change_pauses_placements')"
        ).fetchone()[0]
        self.assertEqual(count, 6)


    def test_campaign_status_change_pauses_active_placements(self):
        self.db.execute(
            "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
            "VALUES('placement-campaign','camp-1','creative-1','feed','active')"
        )
        self.db.execute("UPDATE ad_campaigns SET status='paused' WHERE id='camp-1'")
        self.assertEqual(
            self.db.execute("SELECT status FROM ad_placements WHERE id='placement-campaign'").fetchone()[0],
            "paused",
        )

    def test_creative_status_change_pauses_active_placements(self):
        self.db.execute(
            "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
            "VALUES('placement-creative','camp-1','creative-1','feed','active')"
        )
        self.db.execute("UPDATE ad_creatives SET status='paused' WHERE id='creative-1'")
        self.assertEqual(
            self.db.execute("SELECT status FROM ad_placements WHERE id='placement-creative'").fetchone()[0],
            "paused",
        )

    def test_advertiser_status_change_pauses_active_placements(self):
        self.db.execute(
            "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
            "VALUES('placement-advertiser','camp-1','creative-1','feed','active')"
        )
        self.db.execute("UPDATE advertiser_accounts SET status='suspended' WHERE id='adv-1'")
        self.assertEqual(
            self.db.execute("SELECT status FROM ad_placements WHERE id='placement-advertiser'").fetchone()[0],
            "paused",
        )


if __name__ == "__main__":
    unittest.main()
