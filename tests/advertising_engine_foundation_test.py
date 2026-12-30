import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOUNDATION = ROOT / "worker/migrations/20261230_creator_economy_foundation.sql"
CATALOGUE = ROOT / "worker/migrations/20261230_creator_monetization_catalogue.sql"
MIGRATION = ROOT / "worker/migrations/20261230_advertising_engine_foundation.sql"


class AdvertisingEngineFoundationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text())
        self.db.executescript(FOUNDATION.read_text())
        self.db.executescript(CATALOGUE.read_text())
        self.db.executescript(MIGRATION.read_text())
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('creator','google-creator','creator@example.test',1,'Creator')"
        )
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('advertiser','google-advertiser','advertiser@example.test',1,'Advertiser')"
        )
        self.db.execute(
            "INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('moderator','google-moderator','moderator@example.test',1,'Moderator')"
        )
        self.db.execute(
            "INSERT INTO creator_monetization_content(content_key,owner_id,source_type,content_type,source_id,source_updated_at,eligibility_state,creator_enabled,rights_attested_at,rights_verified_at,policy_reviewed_at) "
            "VALUES('blogger:post-1','creator','blogger','article','post-1',CURRENT_TIMESTAMP,'eligible',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"
        )

    def tearDown(self):
        self.db.close()

    def advertiser_fixture(self):
        self.db.execute(
            "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,status,verification_policy_version,verified_at) "
            "VALUES('adv-1','advertiser','Advertiser Limited','Advertiser','active','ads-policy-v1',CURRENT_TIMESTAMP)"
        )
        self.db.execute(
            "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status,policy_version,reviewed_by,reviewed_at) "
            "VALUES('campaign-1','adv-1','Launch campaign','reach','CPM','KES',100000,10000,'approved','ads-policy-v1','moderator',CURRENT_TIMESTAMP)"
        )
        self.db.execute(
            "INSERT INTO ad_creatives(id,campaign_id,format,headline,media_source,media_reference,media_sha256,status,policy_version,reviewed_by,reviewed_at) "
            "VALUES('creative-1','campaign-1','image','A clear product message','advertiser_upload','asset-1',?, 'approved','ads-policy-v1','moderator',CURRENT_TIMESTAMP)",
            ("a" * 64,)
        )
        self.db.execute(
            "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
            "VALUES('placement-1','campaign-1','creative-1','feed','active')"
        )

    def test_migration_is_repeatable_and_does_not_enroll_or_fund_anyone(self):
        self.db.executescript(MIGRATION.read_text())
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM advertiser_accounts").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM ad_campaigns").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM creator_economic_journals").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM creator_program_enrollments").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM creator_journals").fetchone()[0], 0)

    def test_active_advertiser_and_approved_assets_require_review_evidence(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,status) "
                "VALUES('adv-unverified','advertiser','Unverified Limited','Unverified','active')"
            )
        self.db.execute(
            "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,status,verification_policy_version,verified_at) "
            "VALUES('adv-verified','advertiser','Verified Limited','Verified','active','ads-policy-v1',CURRENT_TIMESTAMP)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status,policy_version) "
                "VALUES('campaign-unreviewed','adv-verified','Unreviewed campaign','reach','CPM','KES',10000,1000,'approved','ads-policy-v1')"
            )
        self.db.execute(
            "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status,policy_version) "
            "VALUES('campaign-pending-review','adv-verified','Pending campaign','reach','CPM','KES',10000,1000,'pending_review','ads-policy-v1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ad_creatives(id,campaign_id,format,headline,media_source,status,policy_version) "
                "VALUES('creative-unreviewed','campaign-pending-review','image','Unreviewed creative','advertiser_upload','approved','ads-policy-v1')"
            )

    def test_advertiser_campaign_creative_and_placement_require_review_before_delivery(self):
        self.advertiser_fixture()
        campaign_status = self.db.execute("SELECT status FROM ad_campaigns WHERE id='campaign-1'").fetchone()[0]
        creative_status = self.db.execute("SELECT status FROM ad_creatives WHERE id='creative-1'").fetchone()[0]
        placement_status = self.db.execute("SELECT status FROM ad_placements WHERE id='placement-1'").fetchone()[0]
        self.assertEqual((campaign_status, creative_status, placement_status), ("approved", "approved", "active"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ad_creatives(id,campaign_id,format,headline,media_source,landing_url,policy_version) "
                "VALUES('bad-creative','campaign-1','image','Bad URL','advertiser_upload','http://unsafe.example','v1')"
            )

    def enable_creator_ads(self):
        self.db.execute(
            "INSERT INTO creator_program_enrollments(creator_id,status,age_verified,identity_verified,payee_verified,policy_version) "
            "VALUES('creator','eligible',1,1,1,'creator-policy-v1')"
        )
        self.db.execute(
            "INSERT INTO creator_monetization_settings(creator_id,terms_version,terms_accepted_at,enabled,ads_enabled) "
            "VALUES('creator','creator-terms-v1',CURRENT_TIMESTAMP,1,1)"
        )

    def test_delivery_requires_unique_signed_event_and_immutable_decision(self):
        self.advertiser_fixture()
        self.enable_creator_ads()
        self.db.execute(
            "INSERT INTO ad_delivery_events(id,event_key_hash,event_nonce_hash,campaign_id,creative_id,placement_id,creator_id,content_key,event_type,viewable_ms,visible_ratio_bp,viewer_session_hash,signature_key_id,signature_verified_at,occurred_at,policy_version) "
            "VALUES('event-1',?,?, 'campaign-1','creative-1','placement-1','creator','blogger:post-1','view',1200,7500,?,'ads-key-1',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ads-policy-v1')",
            ("a" * 64, "b" * 64, "c" * 64)
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ad_delivery_events(id,event_key_hash,event_nonce_hash,campaign_id,creative_id,placement_id,event_type,signature_key_id,signature_verified_at,occurred_at,policy_version) "
                "VALUES('event-duplicate',?,?,'campaign-1','creative-1','placement-1','view','ads-key-1',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'v1')",
                ("a" * 64, "d" * 64)
            )
        self.db.execute(
            "INSERT INTO ad_delivery_decisions(id,delivery_event_id,decision,reason_code,verifier_version) "
            "VALUES('decision-1','event-1','qualified','viewability_threshold_met','verifier-v1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_delivery_decisions SET decision='rejected' WHERE id='decision-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_delivery_events SET viewable_ms=0 WHERE id='event-1'")

    def test_active_placement_requires_approved_advertiser_campaign_and_creative(self):
        self.db.execute(
            "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,status,verification_policy_version,verified_at) "
            "VALUES('adv-1','advertiser','Advertiser Limited','Advertiser','active','ads-policy-v1',CURRENT_TIMESTAMP)"
        )
        self.db.execute(
            "INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status) "
            "VALUES('campaign-pending','adv-1','Pending campaign','reach','CPM','KES',100000,10000,'pending_review')"
        )
        self.db.execute(
            "INSERT INTO ad_creatives(id,campaign_id,format,headline,media_source,status,policy_version,reviewed_by,reviewed_at) "
            "VALUES('creative-pending','campaign-pending','image','Pending creative','advertiser_upload','approved','ads-policy-v1','moderator',CURRENT_TIMESTAMP)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) "
                "VALUES('placement-pending','campaign-pending','creative-pending','feed','active')"
            )

    def test_creator_attributed_delivery_requires_verified_program_terms_and_ads_opt_in(self):
        self.advertiser_fixture()
        event = (
            "INSERT INTO ad_delivery_events(id,event_key_hash,event_nonce_hash,campaign_id,creative_id,placement_id,creator_id,content_key,event_type,signature_key_id,signature_verified_at,occurred_at,policy_version) "
            "VALUES('creator-event',? ,?,'campaign-1','creative-1','placement-1','creator','blogger:post-1','impression','ads-key-1',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'ads-policy-v1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(event, ("d" * 64, "e" * 64))
        self.db.execute(
            "INSERT INTO creator_program_enrollments(creator_id,status,age_verified,identity_verified,payee_verified,policy_version) "
            "VALUES('creator','eligible',1,1,1,'creator-policy-v1')"
        )
        self.db.execute(
            "INSERT INTO creator_monetization_settings(creator_id,terms_version,enabled,ads_enabled) "
            "VALUES('creator','creator-terms-v1',1,1)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(event, ("f" * 64, "g" * 64))
        self.db.execute(
            "UPDATE creator_monetization_settings SET terms_accepted_at=CURRENT_TIMESTAMP WHERE creator_id='creator'"
        )
        self.db.execute(event, ("h" * 64, "i" * 64))
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM ad_delivery_events WHERE id='creator-event'").fetchone()[0],
            1
        )

    def test_campaign_funding_and_billing_currency_match_advertiser_account(self):
        self.advertiser_fixture()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE advertiser_accounts SET currency='USD' WHERE id='adv-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE ad_campaigns SET currency='USD' WHERE id='campaign-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) "
                "VALUES('funding-usd','adv-1','bank_transfer','usd-ref-1','funding_intent',10000,'USD','funding-idempotency-usd1','ads-v1',CURRENT_TIMESTAMP)"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_billing_statements(id,advertiser_id,period_start,period_end,version,currency,qualified_impressions,qualified_views,qualified_clicks,gross_charge_minor,policy_version,reconciliation_status) "
                "VALUES('advertiser-usd','adv-1','2026-12-01','2026-12-02',1,'USD',10,2,1,1000,'ads-v1','verified')"
            )

    def test_confirmed_advertiser_funding_requires_verified_account_and_reference(self):
        self.db.execute(
            "INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,status) "
            "VALUES('adv-pending','advertiser','Pending Limited','Pending','pending_review')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) "
                "VALUES('funding-1','adv-pending','bank_transfer','bank-ref-1','funds_confirmed',10000,'KES','funding-idempotency-0001','ads-v1',CURRENT_TIMESTAMP)"
            )
        self.db.execute("UPDATE advertiser_accounts SET status='active',verified_at=CURRENT_TIMESTAMP,verification_policy_version='ads-policy-v1' WHERE id='adv-pending'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) "
                "VALUES('funding-2','adv-pending','bank_transfer','bank-ref-2','funds_confirmed',10000,'KES','funding-idempotency-0002','ads-v1',CURRENT_TIMESTAMP)"
            )
        self.db.execute(
            "INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,reconciliation_reference,policy_version,occurred_at) "
            "VALUES('funding-3','adv-pending','bank_transfer','bank-ref-3','funds_confirmed',10000,'KES','funding-idempotency-0003','verified-bank-receipt-3','ads-v1',CURRENT_TIMESTAMP)"
        )

    def test_advertising_moderation_history_is_append_only(self):
        self.db.execute(
            "INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version) "
            "VALUES('moderation-1','advertiser','adv-1','advertiser','approved','identity_verified','ads-v1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE advertising_moderation_events SET action='rejected' WHERE id='moderation-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM advertising_moderation_events WHERE id='moderation-1'")

    def test_economic_journal_cannot_post_unbalanced_or_change_after_posting(self):
        self.db.executemany(
            "INSERT INTO creator_economic_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,?,?,?,?,?)",
            [
                ("clearing", "provider", "mpesa", "payment_clearing", "KES", "debit"),
                ("advertiser-liability", "advertiser", "adv-1", "advertiser_funds_liability", "KES", "credit"),
                ("clearing-usd", "provider", "bank", "payment_clearing", "USD", "debit"),
            ]
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_economic_accounts SET account_code='platform_ad_revenue' WHERE id='clearing'")
        self.db.execute(
            "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key) "
            "VALUES('journal-1','advertiser_funding','funding-1','funding_confirmed','KES','funding-idempotency-0001')"
        )
        self.db.execute(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) "
            "VALUES('line-1','journal-1','clearing','KES',25000,0)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_economic_journals SET currency='USD' WHERE id='journal-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='journal-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_economic_journal_lines SET account_id='clearing-usd',currency='USD' WHERE id='line-1'")
        self.db.execute(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) "
            "VALUES('line-2','journal-1','advertiser-liability','KES',0,25000)"
        )
        self.db.execute("UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='journal-1'")
        balance = self.db.execute(
            "SELECT debit_total_minor,credit_total_minor,line_count,status FROM creator_economic_journal_balances WHERE journal_id='journal-1'"
        ).fetchone()
        self.assertEqual(balance, (25000, 25000, 2, "posted"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) "
                "VALUES('line-3','journal-1','clearing','KES',1,0)"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_economic_journals SET description='changed' WHERE id='journal-1'")

    def test_creator_statement_reconciliation_links_and_caps_multiple_advertisers(self):
        self.advertiser_fixture()
        self.db.execute(
            "INSERT INTO advertiser_billing_statements(id,advertiser_id,period_start,period_end,version,currency,qualified_impressions,qualified_views,qualified_clicks,gross_charge_minor,policy_version,reconciliation_status) "
            "VALUES('advertiser-statement-1','adv-1','2026-12-01','2026-12-02',1,'KES',60,24,3,6000,'ads-v1','verified')"
        )
        self.db.execute(
            "INSERT INTO advertiser_billing_statements(id,advertiser_id,period_start,period_end,version,currency,qualified_impressions,qualified_views,qualified_clicks,gross_charge_minor,policy_version,reconciliation_status) "
            "VALUES('advertiser-statement-2','adv-1','2026-12-01','2026-12-02',2,'KES',40,16,2,4000,'ads-v1','verified')"
        )
        self.db.execute(
            "INSERT INTO advertiser_billing_statements(id,advertiser_id,period_start,period_end,version,currency,qualified_impressions,qualified_views,qualified_clicks,gross_charge_minor,policy_version,reconciliation_status) "
            "VALUES('advertiser-statement-3','adv-1','2026-12-01','2026-12-02',3,'KES',1,1,0,100,'ads-v1','verified')"
        )
        self.db.execute(
            "INSERT INTO creator_ad_revenue_statements(id,creator_id,period_start,period_end,version,currency,qualified_impressions,advertiser_gross_minor,provider_fee_minor,tax_withheld_minor,reserve_minor,creator_share_minor,platform_share_minor,policy_version,reconciliation_status) "
            "VALUES('creator-statement','creator','2026-12-01','2026-12-02',1,'KES',100,10000,0,0,0,7000,3000,'ads-v1','awaiting_funds')"
        )
        self.db.execute(
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,idempotency_key,policy_version) "
            "VALUES('reconciliation-1','creator-statement','advertiser-statement-1','creator',1,'KES',6000,4200,'awaiting_funds','reconcile-idempotency-0001','ads-v1')"
        )
        self.db.execute(
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,idempotency_key,policy_version) "
            "VALUES('reconciliation-1-verified','creator-statement','advertiser-statement-1','creator',2,'KES',6000,4200,'verified','reconcile-idempotency-verified1','ads-v1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,idempotency_key,policy_version) "
                "VALUES('reconciliation-invalid-transition','creator-statement','advertiser-statement-1','creator',3,'KES',6000,4200,'awaiting_funds','reconcile-idempotency-invalid1','ads-v1')"
            )
        self.db.execute(
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,idempotency_key,policy_version) "
            "VALUES('reconciliation-2','creator-statement','advertiser-statement-2','creator',1,'KES',4000,2800,'awaiting_funds','reconcile-idempotency-0002','ads-v1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,idempotency_key,policy_version) "
                "VALUES('reconciliation-over','creator-statement','advertiser-statement-3','creator',1,'KES',100,70,'awaiting_funds','reconcile-idempotency-0003','ads-v1')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE creator_ad_statement_reconciliations SET reconciliation_status='verified' WHERE id='reconciliation-1'"
            )

    def test_reconciliation_versions_support_verified_posted_reversed_and_reopened_states(self):
        self.advertiser_fixture()
        self.db.execute(
            "INSERT INTO advertiser_billing_statements(id,advertiser_id,period_start,period_end,version,currency,qualified_impressions,qualified_views,qualified_clicks,gross_charge_minor,policy_version,reconciliation_status) "
            "VALUES('advertiser-statement','adv-1','2026-12-01','2026-12-02',1,'KES',60,24,3,6000,'ads-v1','verified')"
        )
        self.db.execute(
            "INSERT INTO creator_ad_revenue_statements(id,creator_id,period_start,period_end,version,currency,qualified_impressions,advertiser_gross_minor,provider_fee_minor,tax_withheld_minor,reserve_minor,creator_share_minor,platform_share_minor,policy_version,reconciliation_status) "
            "VALUES('creator-statement','creator','2026-12-01','2026-12-02',1,'KES',60,6000,0,0,0,4200,1800,'ads-v1','awaiting_funds')"
        )
        insert_reconciliation = (
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,economic_journal_id,reversal_journal_id,idempotency_key,policy_version) "
            "VALUES(?,?,?,?,1,'KES',6000,4200,'awaiting_funds',NULL,NULL,?,'ads-v1')"
        )
        self.db.execute(insert_reconciliation, ("reconciliation-awaiting","creator-statement","advertiser-statement","creator","reconcile-state-0001"))
        self.db.execute(
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,idempotency_key,policy_version) "
            "VALUES('reconciliation-verified','creator-statement','advertiser-statement','creator',2,'KES',6000,4200,'verified','reconcile-state-0002','ads-v1')"
        )

        self.db.executemany(
            "INSERT INTO creator_economic_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,?,?,?,?,?)",
            [
                ("clearing","platform","","payment_clearing","KES","debit"),
                ("creator-payable","creator","creator","creator_ad_payable","KES","credit"),
                ("platform-revenue","platform","","platform_ad_revenue","KES","credit"),
            ]
        )
        self.db.execute(
            "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key) "
            "VALUES('settlement-journal','ad_delivery_settlement','reconciliation-ledger','ad_settlement','KES','settlement-idempotency-0001')"
        )
        self.db.executemany(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?,?,?,'KES',?,?)",
            [
                ("settlement-line-1","settlement-journal","clearing",6000,0),
                ("settlement-line-2","settlement-journal","creator-payable",0,4200),
                ("settlement-line-3","settlement-journal","platform-revenue",0,1800),
            ]
        )
        self.db.execute(
            "UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='settlement-journal'"
        )
        self.db.execute(
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,economic_journal_id,idempotency_key,policy_version) "
            "VALUES('reconciliation-ledger','creator-statement','advertiser-statement','creator',3,'KES',6000,4200,'ledger_posted','settlement-journal','reconcile-state-0003','ads-v1')"
        )

        self.db.execute("SAVEPOINT invalid_reversal")
        self.db.execute(
            "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key,reverses_journal_id) "
            "VALUES('bad-reversal-journal','accounting_adjustment','reconciliation-reversed-bad','ad_settlement_reversal','KES','bad-reversal-idempotency-0001','settlement-journal')"
        )
        self.db.executemany(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?,?,?,'KES',?,?)",
            [
                ("bad-reversal-line-1","bad-reversal-journal","creator-payable",4100,0),
                ("bad-reversal-line-2","bad-reversal-journal","platform-revenue",1900,0),
                ("bad-reversal-line-3","bad-reversal-journal","clearing",0,6000),
            ]
        )
        self.db.execute(
            "UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='bad-reversal-journal'"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,reversal_journal_id,idempotency_key,policy_version) "
                "VALUES('reconciliation-reversed-bad','creator-statement','advertiser-statement','creator',4,'KES',6000,4200,'reversed','bad-reversal-journal','reconcile-state-bad','ads-v1')"
            )
        self.db.execute("ROLLBACK TO invalid_reversal")
        self.db.execute("RELEASE invalid_reversal")
        self.db.execute(
            "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key,reverses_journal_id) "
            "VALUES('reversal-journal','accounting_adjustment','reconciliation-reversed','ad_settlement_reversal','KES','reversal-idempotency-0001','settlement-journal')"
        )
        self.db.executemany(
            "INSERT INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?,?,?,'KES',?,?)",
            [
                ("reversal-line-1","reversal-journal","creator-payable",4200,0),
                ("reversal-line-2","reversal-journal","platform-revenue",1800,0),
                ("reversal-line-3","reversal-journal","clearing",0,6000),
            ]
        )
        self.db.execute(
            "UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id='reversal-journal'"
        )
        self.db.execute(
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,reversal_journal_id,idempotency_key,policy_version) "
            "VALUES('reconciliation-reversed','creator-statement','advertiser-statement','creator',4,'KES',6000,4200,'reversed','reversal-journal','reconcile-state-0004','ads-v1')"
        )
        self.db.execute(
            "INSERT INTO creator_ad_statement_reconciliations(id,creator_statement_id,advertiser_statement_id,creator_id,version,currency,advertiser_gross_minor,creator_share_minor,reconciliation_status,idempotency_key,policy_version) "
            "VALUES('reconciliation-reopened','creator-statement','advertiser-statement','creator',5,'KES',6000,4200,'awaiting_funds','reconcile-state-0005','ads-v1')"
        )
        states = self.db.execute(
            "SELECT version,reconciliation_status FROM creator_ad_statement_reconciliations WHERE creator_statement_id='creator-statement' ORDER BY version"
        ).fetchall()
        self.assertEqual(states, [
            (1,"awaiting_funds"),(2,"verified"),(3,"ledger_posted"),(4,"reversed"),(5,"awaiting_funds")
        ])

    def test_journal_source_and_idempotency_are_unique(self):
        self.db.execute(
            "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key) "
            "VALUES('journal-1','advertiser_funding','funding-1','funding_confirmed','KES','funding-idempotency-0001')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,idempotency_key) "
                "VALUES('journal-2','advertiser_funding','funding-1','funding_confirmed','KES','funding-idempotency-0002')"
            )


if __name__ == "__main__":
    unittest.main()
