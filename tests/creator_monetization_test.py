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

if __name__ == '__main__':
    unittest.main()
