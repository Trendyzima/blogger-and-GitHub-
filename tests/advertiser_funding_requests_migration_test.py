import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker/migrations/20261231_advertiser_funding_requests.sql"


class AdvertiserFundingRequestMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text())
        self.db.executescript((ROOT / "worker/migrations/20261230_creator_economy_foundation.sql").read_text())
        self.db.executescript((ROOT / "worker/migrations/20261230_creator_monetization_catalogue.sql").read_text())
        self.db.executescript((ROOT / "worker/migrations/20261230_advertising_engine_foundation.sql").read_text())
        self.db.executescript(MIGRATION.read_text())
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('advertiser','google-advertiser','advertiser@example.test',1,'Advertiser')"
        )
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('moderator','google-moderator','moderator@example.test',1,'Moderator')"
        )
        self.db.execute(
            "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,status,verification_policy_version,verified_at) "
            "VALUES('adv-1','advertiser','Advertiser Limited','Advertiser','active','ads-policy-v1',CURRENT_TIMESTAMP)"
        )

    def tearDown(self):
        self.db.close()

    def insert_request(self, request_id="fund-1", advertiser_id="adv-1", key="funding-request-key-0001"):
        self.db.execute(
            "INSERT INTO advertiser_funding_requests(id,advertiser_id,amount_minor,phone,idempotency_key) "
            "VALUES(?,?,10000,'254712345678',?)",
            (request_id, advertiser_id, key),
        )

    def test_migration_is_repeatable_and_does_not_create_funding(self):
        self.db.executescript(MIGRATION.read_text())
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM advertiser_funding_requests").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM advertiser_funding_events").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM creator_economic_journals").fetchone()[0], 0)

    def test_funding_request_requires_active_verified_kes_advertiser(self):
        self.db.execute(
            "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name) "
            "VALUES('adv-pending','advertiser','Pending Limited','Pending')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_request("fund-pending", "adv-pending", "funding-pending-key-0001")

    def test_funding_terms_are_immutable_and_state_transitions_are_bounded(self):
        self.insert_request()
        self.db.execute("UPDATE advertiser_funding_requests SET status='pending',checkout_request_id='ws_CO_123' WHERE id='fund-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE advertiser_funding_requests SET amount_minor=20000 WHERE id='fund-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE advertiser_funding_requests SET status='initiated' WHERE id='fund-1'")
        self.db.execute("UPDATE advertiser_funding_requests SET status='reconciliation_hold' WHERE id='fund-1'")
        self.db.execute("UPDATE advertiser_funding_requests SET status='confirmed',receipt_number='QAB1234567' WHERE id='fund-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE advertiser_funding_requests SET result_description='changed' WHERE id='fund-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM advertiser_funding_requests WHERE id='fund-1'")

    def test_funding_request_requires_whole_kes_amount_and_valid_phone(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_funding_requests(id,advertiser_id,amount_minor,phone,idempotency_key) "
                "VALUES('fund-fraction','adv-1',1050,'254712345678','funding-fraction-key-001')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_funding_requests(id,advertiser_id,amount_minor,phone,idempotency_key) "
                "VALUES('fund-phone','adv-1',10000,'0712345678','funding-phone-key-00001')"
            )

    def test_idempotency_checkout_and_receipt_references_are_unique(self):
        self.insert_request()
        self.db.execute("UPDATE advertiser_funding_requests SET status='pending',checkout_request_id='ws_CO_123' WHERE id='fund-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_request("fund-duplicate-key", "adv-1", "funding-request-key-0001")
        self.insert_request("fund-2", "adv-1", "funding-request-key-0002")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE advertiser_funding_requests SET status='pending',checkout_request_id='ws_CO_123' WHERE id='fund-2'")

    def test_confirmed_funding_event_requires_reconciliation_reference(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) "
                "VALUES('event-no-receipt','adv-1','mpesa','ws_CO_123','funds_confirmed',10000,'KES','funding-confirmed-key-001','ads-funding-v1',CURRENT_TIMESTAMP)"
            )
        self.db.execute(
            "INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,reconciliation_reference,policy_version,occurred_at) "
            "VALUES('event-confirmed','adv-1','mpesa','ws_CO_123','funds_confirmed',10000,'KES','funding-confirmed-key-002','QAB1234567','ads-funding-v1',CURRENT_TIMESTAMP)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE advertiser_funding_events SET amount_minor=20000 WHERE id='event-confirmed'")


if __name__ == "__main__":
    unittest.main()
