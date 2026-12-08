import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class CreatorMonetizationSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.executescript((ROOT / 'worker/schema.sql').read_text())
        self.db.executescript((ROOT / 'worker/schema.sql').read_text())
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('creator','google-creator','creator@example.test',1,'Creator')")
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('supporter','google-supporter','supporter@example.test',1,'Supporter')")
        self.db.execute("INSERT INTO creator_offers(id,creator_id,title,price_kes,billing_interval) VALUES('offer','creator','Supporter',200,'monthly')")

    def tearDown(self):
        self.db.close()

    def test_offer_price_interval_and_status_constraints(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_offers(id,creator_id,title,price_kes,billing_interval) VALUES('bad','creator','Bad',1,'weekly')")

    def test_paid_earnings_exclude_pending_and_failed_payments(self):
        rows = [
            ('paid', 200, 10, 190, 'paid'),
            ('pending', 500, 25, 475, 'pending'),
            ('failed', 300, 15, 285, 'failed'),
        ]
        for ident, amount, fee, net, status in rows:
            self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES(?,?,?,?,?,?,?,?,?)", (ident,'creator','supporter','offer',amount,fee,net,'254712345678',status))
        totals = self.db.execute("SELECT COUNT(DISTINCT CASE WHEN status='paid' THEN supporter_id END),COALESCE(SUM(CASE WHEN status='paid' THEN amount_kes ELSE 0 END),0),COALESCE(SUM(CASE WHEN status='paid' THEN creator_net_kes ELSE 0 END),0),COALESCE(SUM(CASE WHEN status IN ('initiated','pending','reconciliation_hold') THEN amount_kes ELSE 0 END),0) FROM creator_transactions WHERE creator_id='creator'").fetchone()
        self.assertEqual(totals, (1, 200, 190, 500))

    def test_ledger_requires_fee_plus_creator_net_to_equal_gross(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('bad','creator','supporter',200,10,180,'254712345678')")

    def test_duplicate_provider_checkout_and_receipt_are_rejected(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,amount_kes,platform_fee_kes,creator_net_kes,phone,checkout_request_id,receipt_number) VALUES('one','creator','supporter',200,10,190,'254712345678','checkout-one','receipt-one')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,amount_kes,platform_fee_kes,creator_net_kes,phone,checkout_request_id) VALUES('two','creator','supporter',200,10,190,'254712345678','checkout-one')")

    def test_creator_cannot_support_own_offer(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('self','creator','creator',200,10,190,'254712345678')")


    def test_entitlements_are_granted_only_from_paid_transactions(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status,period_start,period_end) VALUES('paid-entitlement','creator','supporter','offer',200,10,190,'254712345678','paid','2026-12-01 10:00:00','2027-01-01 10:00:00')")
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('pending-entitlement','creator','supporter','offer',200,10,190,'254712345678','pending')")
        grant = """INSERT OR IGNORE INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id,starts_at,ends_at,status)
                   SELECT 'cm_'||lower(hex(randomblob(16))),id,creator_id,supporter_id,offer_id,COALESCE(period_start,CURRENT_TIMESTAMP),period_end,'active'
                   FROM creator_transactions WHERE status='paid' AND offer_id IS NOT NULL"""
        self.db.execute(grant)
        rows = self.db.execute("SELECT transaction_id,member_id,ends_at,status FROM creator_memberships").fetchall()
        self.assertEqual(rows, [('paid-entitlement','supporter','2027-01-01 10:00:00','active')])

    def test_membership_grant_is_idempotent_per_payment(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('paid-once','creator','supporter','offer',200,10,190,'254712345678','paid')")
        grant = """INSERT OR IGNORE INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id,starts_at,ends_at,status)
                   SELECT 'cm_'||lower(hex(randomblob(16))),id,creator_id,supporter_id,offer_id,CURRENT_TIMESTAMP,NULL,'active'
                   FROM creator_transactions WHERE id='paid-once' AND status='paid'"""
        self.db.execute(grant)
        self.db.execute(grant)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM creator_memberships WHERE transaction_id='paid-once'").fetchone()[0], 1)

    def test_expired_membership_does_not_grant_current_access(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('paid-expired','creator','supporter','offer',200,10,190,'254712345678','paid')")
        self.db.execute("INSERT INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id,starts_at,ends_at,status) VALUES('membership-expired','paid-expired','creator','supporter','offer','2025-01-01 00:00:00','2025-02-01 00:00:00','active')")
        active = self.db.execute("SELECT COUNT(*) FROM creator_memberships WHERE member_id='supporter' AND status='active' AND starts_at<=CURRENT_TIMESTAMP AND (ends_at IS NULL OR ends_at>CURRENT_TIMESTAMP)").fetchone()[0]
        self.assertEqual(active, 0)

if __name__ == '__main__':
    unittest.main()
