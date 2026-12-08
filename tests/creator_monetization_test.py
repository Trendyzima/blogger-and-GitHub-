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

    def test_payment_intents_do_not_count_as_earnings_without_a_balanced_journal(self):
        rows = [
            ('paid-without-journal', 200, 10, 190, 'paid'),
            ('pending', 500, 25, 475, 'pending'),
            ('failed', 300, 15, 285, 'failed'),
        ]
        for ident, amount, fee, net, status in rows:
            self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES(?,?,?,?,?,?,?,?,?)", (ident,'creator','supporter','offer',amount,fee,net,'254712345678',status))
        totals = self.db.execute("SELECT COUNT(DISTINCT t.supporter_id),COALESCE(SUM(CASE WHEN a.account_code='mpesa_clearing' AND l.debit_minor>0 THEN l.debit_minor ELSE 0 END),0),COALESCE(SUM(CASE WHEN a.account_code='creator_payable' AND l.credit_minor>0 THEN l.credit_minor ELSE 0 END),0) FROM creator_journals j JOIN creator_journal_balances b ON b.journal_id=j.id AND b.debit_total_minor=b.credit_total_minor JOIN creator_transactions t ON t.id=j.transaction_id JOIN creator_journal_lines l ON l.journal_id=j.id JOIN creator_ledger_accounts a ON a.id=l.account_id WHERE t.creator_id='creator' AND t.status='paid'").fetchone()
        self.assertEqual(totals, (0, 0, 0))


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


    def test_offer_price_is_integer_kes_minor_units(self):
        self.db.execute("INSERT INTO creator_offer_prices(offer_id,currency,price_minor) VALUES('offer','KES',20000)")
        self.assertEqual(self.db.execute("SELECT currency,price_minor FROM creator_offer_prices WHERE offer_id='offer'").fetchone(), ('KES',20000))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_offer_prices(offer_id,currency,price_minor) VALUES('bad','KES',2050)")

    def test_transaction_amount_breakdown_is_immutable_and_balanced(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('ledger-tx','creator','supporter','offer',200,10,190,'254712345678')")
        self.db.execute("INSERT INTO creator_transaction_components(transaction_id,currency,gross_minor,provider_fee_minor,platform_fee_minor,tax_withheld_minor,reserve_minor,creator_net_minor) VALUES('ledger-tx','KES',20000,0,1000,0,0,19000)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_transaction_components SET creator_net_minor=18000 WHERE transaction_id='ledger-tx'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM creator_transaction_components WHERE transaction_id='ledger-tx'")

    def test_creator_payment_journal_balances_and_is_immutable(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('journal-tx','creator','supporter','offer',200,10,190,'254712345678')")
        self.db.execute("INSERT INTO creator_transaction_components(transaction_id,currency,gross_minor,provider_fee_minor,platform_fee_minor,tax_withheld_minor,reserve_minor,creator_net_minor) VALUES('journal-tx','KES',20000,0,1000,0,0,19000)")
        accounts = [
            ('clearing','platform','testagram','mpesa_clearing','debit'),
            ('creator-payable','creator','creator','creator_payable','credit'),
            ('fee-revenue','platform','testagram','platform_fee_revenue','credit'),
        ]
        for ident, owner_type, owner_id, code, normal in accounts:
            self.db.execute("INSERT INTO creator_ledger_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,?,?,?,'KES',?)", (ident,owner_type,owner_id,code,normal))
        self.db.execute("INSERT INTO creator_journals(id,transaction_id,entry_type,currency,description,idempotency_key) VALUES('journal','journal-tx','payment_confirmed','KES','Test payment','creator-payment-confirmed:journal-tx')")
        self.db.executemany("INSERT INTO creator_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?, 'journal', ?, 'KES', ?, ?)", [('debit','clearing',20000,0),('creator-credit','creator-payable',0,19000),('fee-credit','fee-revenue',0,1000)])
        balance = self.db.execute("SELECT debit_total_minor,credit_total_minor,line_count FROM creator_journal_balances WHERE journal_id='journal'").fetchone()
        self.assertEqual(balance,(20000,20000,3))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_journal_lines SET credit_minor=18000 WHERE id='creator-credit'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM creator_journals WHERE id='journal'")

    def test_journal_is_idempotent_per_transaction(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('idempotent-tx','creator','supporter',200,10,190,'254712345678')")
        self.db.execute("INSERT INTO creator_journals(id,transaction_id,entry_type,currency,idempotency_key) VALUES('journal-one','idempotent-tx','payment_confirmed','KES','payment-one')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_journals(id,transaction_id,entry_type,currency,idempotency_key) VALUES('journal-two','idempotent-tx','payment_confirmed','KES','payment-two')")

    def test_checkout_idempotency_key_is_unique_per_supporter(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('idem-one','creator','supporter','offer',200,10,190,'254712345678')")
        self.db.execute("INSERT INTO creator_checkout_idempotency(supporter_id,idempotency_key,offer_id,transaction_id) VALUES('supporter','0123456789abcdef0123456789abcdef','offer','idem-one')")
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('idem-two','creator','supporter','offer',200,10,190,'254712345678')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_checkout_idempotency(supporter_id,idempotency_key,offer_id,transaction_id) VALUES('supporter','0123456789abcdef0123456789abcdef','offer','idem-two')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM creator_checkout_idempotency WHERE supporter_id='supporter'")

    def test_unbalanced_journal_is_not_a_confirmed_creator_earning(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('unbalanced-tx','creator','supporter','offer',200,10,190,'254712345678','paid')")
        for ident, owner_type, owner_id, code, normal in [('cash','platform','testagram','mpesa_clearing','debit'),('creator-payable','creator','creator','creator_payable','credit')]:
            self.db.execute("INSERT INTO creator_ledger_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,?,?,?,'KES',?)", (ident,owner_type,owner_id,code,normal))
        self.db.execute("INSERT INTO creator_journals(id,transaction_id,entry_type,currency,idempotency_key) VALUES('unbalanced-journal','unbalanced-tx','payment_confirmed','KES','unbalanced-one')")
        self.db.executemany("INSERT INTO creator_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?, 'unbalanced-journal', ?, 'KES', ?, ?)", [('debit','cash',20000,0),('credit','creator-payable',0,19000)])
        valid = self.db.execute("SELECT COUNT(*) FROM creator_journal_balances WHERE journal_id='unbalanced-journal' AND debit_total_minor=credit_total_minor").fetchone()[0]
        self.assertEqual(valid,0)

    def test_journal_line_currency_must_match_account_and_header(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,amount_kes,platform_fee_kes,creator_net_kes,phone) VALUES('currency-tx','creator','supporter',200,10,190,'254712345678')")
        self.db.execute("INSERT INTO creator_ledger_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES('currency-cash','platform','testagram','mpesa_clearing','KES','debit')")
        self.db.execute("INSERT INTO creator_journals(id,transaction_id,entry_type,currency,idempotency_key) VALUES('currency-journal','currency-tx','payment_confirmed','KES','currency-one')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES('wrong-currency','currency-journal','currency-cash','USD',20000,0)")

    def test_membership_is_unique_per_confirmed_transaction(self):
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('member-tx','creator','supporter','offer',200,10,190,'254712345678','paid')")
        self.db.execute("INSERT INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id,starts_at,ends_at,status) VALUES('membership','member-tx','creator','supporter','offer',CURRENT_TIMESTAMP,datetime('now','+1 month'),'active')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id) VALUES('duplicate-membership','member-tx','creator','supporter','offer')")
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('self-tx','creator','supporter','offer',200,10,190,'254712345678','paid')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id) VALUES('self-membership','self-tx','creator','creator','offer')")

    def test_ledger_accounts_are_immutable(self):
        self.db.execute("INSERT INTO creator_ledger_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES('cash','platform','testagram','mpesa_clearing','KES','debit')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_ledger_accounts SET normal_balance='credit' WHERE id='cash'")


    def test_exclusive_content_offer_must_belong_to_the_creator(self):
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('other-creator','google-other','other@example.test',1,'Other Creator')")
        self.db.execute("INSERT INTO creator_offers(id,creator_id,title,price_kes,billing_interval) VALUES('other-offer','other-creator','Other tier',300,'monthly')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_exclusive_content(id,creator_id,offer_id,title,body) VALUES('wrong-owner','creator','other-offer','Wrong owner','Secret body')")

    def test_exclusive_content_requires_paid_membership_and_balanced_journal(self):
        self.db.execute("INSERT INTO creator_exclusive_content(id,creator_id,offer_id,title,preview,body,status,published_at) VALUES('exclusive','creator','offer','Members only','Member teaser','Full private body','published',CURRENT_TIMESTAMP)")
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('paid-exclusive','creator','supporter','offer',200,10,190,'254712345678','paid')")
        self.db.execute("INSERT INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id,starts_at,ends_at,status) VALUES('active-membership','paid-exclusive','creator','supporter','offer',CURRENT_TIMESTAMP,datetime('now','+1 month'),'active')")
        access_query = """SELECT c.body FROM creator_exclusive_content c WHERE c.id=? AND (c.creator_id=? OR EXISTS(
          SELECT 1 FROM creator_memberships m
          JOIN creator_transactions t ON t.id=m.transaction_id AND t.status='paid'
          JOIN creator_journals j ON j.transaction_id=t.id
          JOIN creator_journal_balances b ON b.journal_id=j.id AND b.debit_total_minor=b.credit_total_minor AND b.line_count>=2
          WHERE m.member_id=? AND m.creator_id=c.creator_id AND m.offer_id=c.offer_id
            AND m.status='active' AND m.starts_at<=CURRENT_TIMESTAMP AND (m.ends_at IS NULL OR m.ends_at>CURRENT_TIMESTAMP)))"""
        args = ('exclusive','supporter','supporter')
        self.assertIsNone(self.db.execute(access_query,args).fetchone(), "A paid flag and membership alone are insufficient without a balanced journal")
        for ident,owner_type,owner_id,code,normal in [('cash','platform','testagram','mpesa_clearing','debit'),('payable','creator','creator','creator_payable','credit')]:
            self.db.execute("INSERT INTO creator_ledger_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,?,?,?,'KES',?)",(ident,owner_type,owner_id,code,normal))
        self.db.execute("INSERT INTO creator_journals(id,transaction_id,entry_type,currency,idempotency_key) VALUES('exclusive-journal','paid-exclusive','payment_confirmed','KES','exclusive-journal-key')")
        self.db.executemany("INSERT INTO creator_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?, 'exclusive-journal', ?, 'KES', ?, ?)", [('debit','cash',20000,0),('credit','payable',0,20000)])
        self.assertEqual(self.db.execute(access_query,args).fetchone(), ('Full private body',))
        self.db.execute("UPDATE creator_memberships SET ends_at='2020-01-01 00:00:00' WHERE id='active-membership'")
        self.assertIsNone(self.db.execute(access_query,args).fetchone(), "Expired membership must lose access")

    def test_one_time_support_does_not_create_membership_entitlements(self):
        self.db.execute("INSERT INTO creator_offers(id,creator_id,title,price_kes,billing_interval) VALUES('one-time-offer','creator','One-time support',200,'one_time')")
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('one-time-tx','creator','supporter','one-time-offer',200,10,190,'254712345678','paid')")
        grant = """INSERT OR IGNORE INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id,starts_at,ends_at,status)
          SELECT 'cm_'||lower(hex(randomblob(16))),t.id,t.creator_id,t.supporter_id,t.offer_id,CURRENT_TIMESTAMP,
            CASE WHEN o.billing_interval='monthly' THEN datetime('now','+1 month') WHEN o.billing_interval='yearly' THEN datetime('now','+1 year') ELSE NULL END,'active'
          FROM creator_transactions t JOIN creator_offers o ON o.id=t.offer_id
          WHERE t.id='one-time-tx' AND t.status='paid' AND o.billing_interval IN ('monthly','yearly')"""
        self.db.execute(grant)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM creator_memberships WHERE transaction_id='one-time-tx'").fetchone()[0],0)

    def test_creator_can_read_own_draft_without_publishing_it(self):
        self.db.execute("INSERT INTO creator_exclusive_content(id,creator_id,offer_id,title,body,status) VALUES('private-draft','creator','offer','Draft content','Not published','draft')")
        own = self.db.execute("SELECT body FROM creator_exclusive_content WHERE id='private-draft' AND creator_id='creator'").fetchone()
        published = self.db.execute("SELECT body FROM creator_exclusive_content WHERE id='private-draft' AND status='published'").fetchone()
        self.assertEqual(own, ('Not published',))
        self.assertIsNone(published)

if __name__ == '__main__':
    unittest.main()
