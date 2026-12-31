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
]


class CampaignBudgetReservationTests(unittest.TestCase):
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
        self.post_funding(100000)

    def tearDown(self):
        self.db.close()

    def post_funding(self, amount):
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
            "VALUES('fund-debit','fund-journal','clearing','KES',?,0)",
            (amount,),
        )
        self.db.execute(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) "
            "VALUES('fund-credit','fund-journal','liability','KES',0,?)",
            (amount,),
        )
        self.db.execute(
            "UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='fund-journal'"
        )

    def add_campaign(self, campaign_id, amount):
        self.db.execute(
            "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status,policy_version,reviewed_by,reviewed_at) "
            "VALUES(?, 'adv-1', ?, 'reach','CPM','KES',?, ?, 'draft','ads-policy-v1','moderator',CURRENT_TIMESTAMP)",
            (campaign_id, campaign_id, amount, min(amount, 20000)),
        )
        self.db.execute(
            "INSERT INTO ad_campaign_pricing(campaign_id,unit_rate_minor) VALUES(?,100)",
            (campaign_id,),
        )
        self.db.execute("UPDATE ad_campaigns SET status='approved' WHERE id=?", (campaign_id,))

    def reserve(self, campaign_id, amount):
        self.db.execute(
            "INSERT INTO ad_campaign_budget_reservations(id,campaign_id,advertiser_id,amount_minor,currency,idempotency_key) "
            "VALUES(?,?,'adv-1',?,'KES',?)",
            ("budget-" + campaign_id, campaign_id, amount, "budget-reservation-" + campaign_id),
        )

    def test_migration_is_repeatable_and_does_not_reserve_budget(self):
        self.db.executescript((ROOT / "worker/migrations/20261231_ad_campaign_budget_reservations.sql").read_text())
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM ad_campaign_budget_reservations").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM ad_campaigns").fetchone()[0], 0)

    def test_reservation_requires_approved_campaign_and_active_advertiser(self):
        self.db.execute(
            "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status) "
            "VALUES('pending','adv-1','Pending campaign','reach','CPM','KES',50000,10000,'draft')"
        )
        self.db.execute("INSERT INTO ad_campaign_pricing(campaign_id,unit_rate_minor) VALUES('pending',100)")
        self.db.execute("UPDATE ad_campaigns SET status='pending_review' WHERE id='pending'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.reserve("pending", 50000)

    def test_campaign_budget_cannot_exceed_posted_unreserved_funds(self):
        self.add_campaign("campaign-60k", 60000)
        self.reserve("campaign-60k", 60000)
        self.add_campaign("campaign-50k", 50000)
        with self.assertRaises(sqlite3.IntegrityError):
            self.reserve("campaign-50k", 50000)
        balance = self.db.execute(
            "SELECT reserved_minor,released_minor,status FROM ad_campaign_budget_balances WHERE campaign_id='campaign-60k'"
        ).fetchone()
        self.assertEqual(balance, (60000, 0, "reserved"))

    def test_reservation_terms_are_immutable_and_history_cannot_be_deleted(self):
        self.add_campaign("campaign-1", 50000)
        self.reserve("campaign-1", 50000)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_campaign_budget_reservations SET amount_minor=40000 WHERE campaign_id='campaign-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM ad_campaign_budget_reservations WHERE campaign_id='campaign-1'")

    def test_released_budget_can_only_be_reserved_again_when_funds_are_available(self):
        self.add_campaign("campaign-1", 60000)
        self.reserve("campaign-1", 60000)
        self.db.execute(
            "UPDATE ad_campaign_budget_reservations SET status='released',release_reason='campaign_paused',released_at=CURRENT_TIMESTAMP WHERE campaign_id='campaign-1'"
        )
        self.add_campaign("campaign-2", 50000)
        self.reserve("campaign-2", 50000)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE ad_campaign_budget_reservations SET status='reserved',release_reason='',released_at=NULL WHERE campaign_id='campaign-1'"
            )
        self.db.execute(
            "UPDATE ad_campaign_budget_reservations SET status='released',release_reason='campaign_ended',released_at=CURRENT_TIMESTAMP WHERE campaign_id='campaign-2'"
        )
        self.db.execute(
            "UPDATE ad_campaign_budget_reservations SET status='reserved',release_reason='',released_at=NULL WHERE campaign_id='campaign-1'"
        )
        status = self.db.execute(
            "SELECT status FROM ad_campaign_budget_reservations WHERE campaign_id='campaign-1'"
        ).fetchone()[0]
        self.assertEqual(status, "reserved")

    def test_reservation_amount_must_match_campaign_total_and_currency(self):
        self.add_campaign("campaign-1", 50000)
        with self.assertRaises(sqlite3.IntegrityError):
            self.reserve("campaign-1", 40000)


if __name__ == "__main__":
    unittest.main()
