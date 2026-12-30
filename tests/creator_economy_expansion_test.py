import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "worker/migrations/20261230_creator_economy_foundation.sql"

class CreatorEconomyExpansionTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript((ROOT / "worker/schema.sql").read_text())
        self.db.executescript(MIGRATION.read_text())
        self.db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('creator','google-creator','creator@example.test',1,'Creator')")

    def tearDown(self):
        self.db.close()

    def test_migration_is_repeatable_and_does_not_enroll_existing_members(self):
        self.db.executescript(MIGRATION.read_text())
        self.assertIsNone(self.db.execute("SELECT creator_id FROM creator_program_enrollments WHERE creator_id='creator'").fetchone())

    def test_program_defaults_closed_and_review_history_is_append_only(self):
        self.db.execute("INSERT INTO creator_program_enrollments(creator_id) VALUES('creator')")
        row = self.db.execute("SELECT status,age_verified,identity_verified,payee_verified FROM creator_program_enrollments WHERE creator_id='creator'").fetchone()
        self.assertEqual(row,("not_enrolled",0,0,0))
        self.db.execute("INSERT INTO creator_program_reviews(id,creator_id,previous_status,next_status,reason_code,policy_version) VALUES('review','creator','not_enrolled','pending_review','creator_requested','v1')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_program_reviews SET next_status='eligible' WHERE id='review'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM creator_program_reviews WHERE id='review'")

    def test_ad_impressions_are_deduplicated_public_only_and_immutable(self):
        self.db.execute("INSERT INTO creator_ad_impression_events(id,event_key_hash,creator_id,post_key,placement_kind,placement_id,content_visibility,policy_version,viewable_ms,visible_ratio_bp,occurred_at) VALUES('event','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','creator','post-1','short_video','slot-1','public','ads-v1',1000,5000,CURRENT_TIMESTAMP)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_ad_impression_events(id,event_key_hash,creator_id,post_key,placement_kind,placement_id,content_visibility,policy_version,viewable_ms,visible_ratio_bp,occurred_at) VALUES('event-2','a'*64,'creator','post-1','short_video','slot-1','public','ads-v1',1000,5000,CURRENT_TIMESTAMP)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_ad_impression_events(id,event_key_hash,creator_id,post_key,placement_kind,placement_id,content_visibility,policy_version,viewable_ms,visible_ratio_bp,occurred_at) VALUES('private','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb','creator','post-2','feed','slot-2','followers','ads-v1',1000,5000,CURRENT_TIMESTAMP)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_ad_impression_events SET creator_id='creator' WHERE id='event'")

    def test_ad_revenue_snapshot_requires_exact_integer_allocation_and_is_immutable(self):
        self.db.execute("INSERT INTO creator_ad_revenue_statements(id,creator_id,period_start,period_end,version,currency,qualified_impressions,advertiser_gross_minor,provider_fee_minor,tax_withheld_minor,reserve_minor,creator_share_minor,platform_share_minor,policy_version,reconciliation_status) VALUES('statement','creator','2026-12-01','2027-01-01',1,'KES',1000,10000,500,500,500,6000,2500,'ads-v1','estimated')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE creator_ad_revenue_statements SET reconciliation_status='ledger_posted' WHERE id='statement'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM creator_ad_revenue_statements WHERE id='statement'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO creator_ad_revenue_statements(id,creator_id,period_start,period_end,version,currency,qualified_impressions,advertiser_gross_minor,provider_fee_minor,tax_withheld_minor,reserve_minor,creator_share_minor,platform_share_minor,policy_version,reconciliation_status) VALUES('bad','creator','2026-12-01','2027-01-01',1,'KES',1000,10000,500,500,500,5000,2500,'ads-v1','estimated')")

if __name__ == "__main__":
    unittest.main()
