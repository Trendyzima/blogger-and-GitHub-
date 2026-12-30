import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class CreatorMonetizationSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.execute('PRAGMA foreign_keys=ON')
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

    def test_exclusive_content_requires_a_current_matching_membership(self):
        self.db.execute("INSERT INTO creator_exclusive_content(id,creator_id,offer_id,title,preview,body,status,published_at) VALUES('exclusive','creator','offer','Members only','Preview only','Full private body','published',CURRENT_TIMESTAMP)")
        query = """SELECT c.body FROM creator_exclusive_content c
                   WHERE c.id=? AND (c.creator_id=? OR EXISTS(
                     SELECT 1 FROM creator_memberships m
                     WHERE m.member_id=? AND m.creator_id=c.creator_id AND m.offer_id=c.offer_id
                       AND m.status='active' AND m.starts_at<=CURRENT_TIMESTAMP
                       AND (m.ends_at IS NULL OR m.ends_at>CURRENT_TIMESTAMP)))"""
        self.assertIsNone(self.db.execute(query, ('exclusive','supporter','supporter')).fetchone())
        self.db.execute("INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES('paid-exclusive','creator','supporter','offer',200,10,190,'254712345678','paid')")
        self.db.execute("INSERT INTO creator_memberships(id,transaction_id,creator_id,member_id,offer_id,starts_at,ends_at,status) VALUES('active-membership','paid-exclusive','creator','supporter','offer',CURRENT_TIMESTAMP,datetime('now','+1 month'),'active')")
        self.assertEqual(self.db.execute(query, ('exclusive','supporter','supporter')).fetchone(), ('Full private body',))
        self.db.execute("UPDATE creator_memberships SET ends_at='2020-01-01 00:00:00' WHERE id='active-membership'")
        self.assertIsNone(self.db.execute(query, ('exclusive','supporter','supporter')).fetchone())

    def test_creator_can_read_own_draft_without_publishing_it(self):
        self.db.execute("INSERT INTO creator_exclusive_content(id,creator_id,offer_id,title,body,status) VALUES('private-draft','creator','offer','Draft content','Not published','draft')")
        own = self.db.execute("SELECT body FROM creator_exclusive_content WHERE id='private-draft' AND creator_id='creator'").fetchone()
        public = self.db.execute("SELECT body FROM creator_exclusive_content WHERE id='private-draft' AND status='published'").fetchone()
        self.assertEqual(own, ('Not published',))
        self.assertIsNone(public)


    def test_additive_monetization_catalogue_migration_is_idempotent(self):
        migration = (ROOT / 'worker/migrations/20261230_creator_monetization_catalogue.sql').read_text()
        self.db.executescript(migration)
        self.db.executescript(migration)
        self.db.execute("INSERT INTO creator_monetization_settings(creator_id,terms_version,terms_accepted_at,enabled) VALUES('creator','blueski-creator-monetization-v1',CURRENT_TIMESTAMP,1)")
        self.db.execute("INSERT INTO creator_monetization_content(content_key,owner_id,source_type,content_type,source_id,source_updated_at) VALUES('blogger:post-1','creator','blogger','article','post-1',CURRENT_TIMESTAMP)")
        row = self.db.execute("SELECT eligibility_state,creator_enabled FROM creator_monetization_content WHERE content_key='blogger:post-1'").fetchone()
        self.assertEqual(row, ('pending_review', 1))
        self.assertEqual(self.db.execute("SELECT enabled FROM creator_monetization_settings WHERE creator_id='creator'").fetchone(), (1,))

    def test_catalogue_content_cannot_be_reassigned_between_creators(self):
        migration = (ROOT / 'worker/migrations/20261230_creator_monetization_catalogue.sql').read_text()
        self.db.executescript(migration)
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('other','google-other','other@example.test',1,'Other')")
        self.db.execute("INSERT INTO creator_monetization_content(content_key,owner_id,source_type,content_type,source_id,source_updated_at) VALUES('blogger:owned','creator','blogger','article','owned',CURRENT_TIMESTAMP)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_monetization_content(content_key,owner_id,source_type,content_type,source_id,source_updated_at) VALUES('blogger:owned','other','blogger','article','owned',CURRENT_TIMESTAMP)")

    def test_creator_monetization_audit_is_append_only(self):
        migration = (ROOT / 'worker/migrations/20261230_creator_monetization_catalogue.sql').read_text()
        self.db.executescript(migration)
        self.db.execute("INSERT INTO creator_monetization_audit(id,creator_id,actor_id,action) VALUES('audit-one','creator','creator','terms_accepted')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_monetization_audit SET action='creator_disabled' WHERE id='audit-one'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM creator_monetization_audit WHERE id='audit-one'")


    def test_creator_wallet_projection_counts_only_balanced_journals(self):
        migration = (ROOT / 'worker/migrations/20261230_creator_monetization_catalogue.sql').read_text()
        self.db.executescript(migration)
        for ident, status, net, fee in [('balanced-tx', 'paid', 190, 10), ('unbalanced-tx', 'paid', 180, 20)]:
            self.db.execute(
                "INSERT INTO creator_transactions(id,creator_id,supporter_id,offer_id,amount_kes,platform_fee_kes,creator_net_kes,phone,status) VALUES(?,?,?,?,?,?,?,?,?)",
                (ident, 'creator', 'supporter', 'offer', 200, fee, net, '254712345678', status),
            )
        accounts = [
            ('wallet-clearing', 'platform', 'testagram', 'mpesa_clearing', 'debit'),
            ('wallet-creator', 'creator', 'creator', 'creator_payable', 'credit'),
        ]
        for ident, owner_type, owner_id, code, normal in accounts:
            self.db.execute("INSERT INTO creator_ledger_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,?,?,?,'KES',?)", (ident, owner_type, owner_id, code, normal))
        for journal_id, tx_id, creator_credit, clearing_debit in [('balanced-journal', 'balanced-tx', 19000, 19000), ('unbalanced-journal', 'unbalanced-tx', 18000, 20000)]:
            self.db.execute("INSERT INTO creator_journals(id,transaction_id,entry_type,currency,idempotency_key) VALUES(?,?,'payment_confirmed','KES',?)", (journal_id, tx_id, journal_id))
            self.db.executemany("INSERT INTO creator_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?,?,?,'KES',?,?)", [
                (journal_id + '-debit', journal_id, 'wallet-clearing', clearing_debit, 0),
                (journal_id + '-credit', journal_id, 'wallet-creator', 0, creator_credit),
            ])
        wallet = self.db.execute(
            """SELECT COALESCE(SUM(l.credit_minor-l.debit_minor),0)
               FROM creator_ledger_accounts a
               LEFT JOIN creator_journal_lines l ON l.account_id=a.id
               LEFT JOIN creator_journals j ON j.id=l.journal_id
               LEFT JOIN creator_journal_balances b ON b.journal_id=j.id
                 AND b.debit_total_minor=b.credit_total_minor AND b.line_count>=2
               WHERE a.owner_type='creator' AND a.owner_id='creator'
                 AND a.account_code='creator_payable'
                 AND (l.id IS NULL OR b.journal_id IS NOT NULL)"""
        ).fetchone()[0]
        lifetime = self.db.execute(
            """SELECT COALESCE(SUM(t.creator_net_kes*100),0)
               FROM creator_transactions t
               JOIN creator_journals j ON j.transaction_id=t.id
               JOIN creator_journal_balances b ON b.journal_id=j.id
                 AND b.debit_total_minor=b.credit_total_minor AND b.line_count>=2
               WHERE t.creator_id='creator' AND t.status='paid'"""
        ).fetchone()[0]
        self.assertEqual(wallet, 19000)
        self.assertEqual(lifetime, 19000)


    def test_advertising_wallet_balance_uses_only_posted_balanced_economic_journals(self):
        self.db.executescript((ROOT / 'worker/migrations/20261230_creator_economy_foundation.sql').read_text())
        self.db.executescript((ROOT / 'worker/migrations/20261230_creator_monetization_catalogue.sql').read_text())
        self.db.executescript((ROOT / 'worker/migrations/20261230_advertising_engine_foundation.sql').read_text())
        accounts = [
            ('ad-clearing', 'platform', 'blueski', 'advertiser_funds_liability', 'credit'),
            ('ad-creator', 'creator', 'creator', 'creator_ad_payable', 'credit'),
            ('ad-platform', 'platform', 'blueski', 'platform_ad_revenue', 'credit'),
        ]
        for ident, owner_type, owner_id, code, normal in accounts:
            self.db.execute(
                "INSERT INTO creator_economic_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,?,?,?,'KES',?)",
                (ident, owner_type, owner_id, code, normal),
            )
        self.db.execute(
            "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key) VALUES('ad-journal','ad_delivery_settlement','settlement-1','creator_split','KES','ad-settlement-idempotency-1')"
        )
        self.db.executemany(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?, 'ad-journal', ?, 'KES', ?, ?)",
            [('ad-debit','ad-clearing',10000,0),('ad-creator-credit','ad-creator',0,8000),('ad-platform-credit','ad-platform',0,2000)],
        )
        # A draft is deliberately excluded from the creator wallet.
        query = """SELECT COALESCE(SUM(l.credit_minor-l.debit_minor),0)
                   FROM creator_economic_accounts a
                   JOIN creator_economic_journal_lines l ON l.account_id=a.id
                   JOIN creator_economic_journals j ON j.id=l.journal_id AND j.status='posted'
                   JOIN creator_economic_journal_balances b ON b.journal_id=j.id
                     AND b.debit_total_minor=b.credit_total_minor AND b.line_count>=2
                   WHERE a.owner_type='creator' AND a.owner_id='creator'
                     AND a.account_code='creator_ad_payable' AND a.currency='KES' AND j.currency='KES'"""
        self.assertEqual(self.db.execute(query).fetchone()[0], 0)
        self.db.execute("UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='ad-journal'")
        self.assertEqual(self.db.execute(query).fetchone()[0], 8000)


if __name__ == '__main__':
    unittest.main()
