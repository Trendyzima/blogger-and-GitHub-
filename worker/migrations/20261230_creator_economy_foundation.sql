-- Blueski creator-economy expansion foundation.
-- This migration creates empty, additive structures only. It does not enroll existing
-- members, enable payment collection, or create payout destinations.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS creator_program_enrollments (
  creator_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_enrolled'
    CHECK(status IN ('not_enrolled','pending_review','eligible','restricted','suspended','rejected')),
  region_code TEXT NOT NULL DEFAULT 'KE' CHECK(length(region_code)=2),
  age_verified INTEGER NOT NULL DEFAULT 0 CHECK(age_verified IN (0,1)),
  identity_verified INTEGER NOT NULL DEFAULT 0 CHECK(identity_verified IN (0,1)),
  payee_verified INTEGER NOT NULL DEFAULT 0 CHECK(payee_verified IN (0,1)),
  policy_version TEXT NOT NULL DEFAULT '',
  review_reason_code TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_program_status
  ON creator_program_enrollments(status,region_code,updated_at DESC);

CREATE TABLE IF NOT EXISTS creator_program_reviews (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  previous_status TEXT NOT NULL,
  next_status TEXT NOT NULL
    CHECK(next_status IN ('not_enrolled','pending_review','eligible','restricted','suspended','rejected')),
  reason_code TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  evidence_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_program_reviews_creator
  ON creator_program_reviews(creator_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_program_reviews_no_update
  BEFORE UPDATE ON creator_program_reviews
  BEGIN SELECT RAISE(ABORT,'creator program review history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS creator_program_reviews_no_delete
  BEFORE DELETE ON creator_program_reviews
  BEGIN SELECT RAISE(ABORT,'creator program review history is append-only'); END;

CREATE TABLE IF NOT EXISTS creator_monetization_settings (
  creator_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  terms_version TEXT NOT NULL DEFAULT '',
  terms_accepted_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  ads_enabled INTEGER NOT NULL DEFAULT 0 CHECK(ads_enabled IN (0,1)),
  tips_enabled INTEGER NOT NULL DEFAULT 0 CHECK(tips_enabled IN (0,1)),
  memberships_enabled INTEGER NOT NULL DEFAULT 0 CHECK(memberships_enabled IN (0,1)),
  gifts_enabled INTEGER NOT NULL DEFAULT 0 CHECK(gifts_enabled IN (0,1)),
  brand_deals_enabled INTEGER NOT NULL DEFAULT 0 CHECK(brand_deals_enabled IN (0,1)),
  affiliate_enabled INTEGER NOT NULL DEFAULT 0 CHECK(affiliate_enabled IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Raw qualified-view candidates are deduplicated by a server-derived opaque event key.
-- This table deliberately stores no raw viewer identity or client-supplied earnings.
CREATE TABLE IF NOT EXISTS creator_ad_impression_events (
  id TEXT PRIMARY KEY,
  event_key_hash TEXT NOT NULL UNIQUE CHECK(length(event_key_hash) BETWEEN 32 AND 128),
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  post_key TEXT NOT NULL,
  placement_kind TEXT NOT NULL CHECK(placement_kind IN ('feed','short_video','long_video','live')),
  placement_id TEXT NOT NULL,
  content_visibility TEXT NOT NULL CHECK(content_visibility='public'),
  policy_version TEXT NOT NULL,
  viewable_ms INTEGER NOT NULL CHECK(viewable_ms BETWEEN 0 AND 600000),
  visible_ratio_bp INTEGER NOT NULL CHECK(visible_ratio_bp BETWEEN 0 AND 10000),
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_ad_events_creator_time
  ON creator_ad_impression_events(creator_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_ad_events_post_time
  ON creator_ad_impression_events(post_key,occurred_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_ad_impression_events_no_update
  BEFORE UPDATE ON creator_ad_impression_events
  BEGIN SELECT RAISE(ABORT,'creator ad impression events are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_ad_impression_events_no_delete
  BEFORE DELETE ON creator_ad_impression_events
  BEGIN SELECT RAISE(ABORT,'creator ad impression events are immutable'); END;

CREATE TABLE IF NOT EXISTS creator_ad_impression_decisions (
  id TEXT PRIMARY KEY,
  impression_event_id TEXT NOT NULL UNIQUE REFERENCES creator_ad_impression_events(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK(decision IN ('qualified','rejected','held')),
  reason_code TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_ad_decisions_decision
  ON creator_ad_impression_decisions(decision,decided_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_ad_impression_decisions_no_update
  BEFORE UPDATE ON creator_ad_impression_decisions
  BEGIN SELECT RAISE(ABORT,'creator ad impression decisions are append-only'); END;
CREATE TRIGGER IF NOT EXISTS creator_ad_impression_decisions_no_delete
  BEFORE DELETE ON creator_ad_impression_decisions
  BEGIN SELECT RAISE(ABORT,'creator ad impression decisions are append-only'); END;

-- Period statements are immutable snapshots. They are not cash and cannot become payable
-- until independently reconciled to advertiser funds and posted through the creator ledger.
CREATE TABLE IF NOT EXISTS creator_ad_revenue_statements (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>0),
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  qualified_impressions INTEGER NOT NULL CHECK(qualified_impressions>=0),
  advertiser_gross_minor INTEGER NOT NULL CHECK(advertiser_gross_minor>=0),
  provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0),
  tax_withheld_minor INTEGER NOT NULL DEFAULT 0 CHECK(tax_withheld_minor>=0),
  reserve_minor INTEGER NOT NULL DEFAULT 0 CHECK(reserve_minor>=0),
  creator_share_minor INTEGER NOT NULL CHECK(creator_share_minor>=0),
  platform_share_minor INTEGER NOT NULL CHECK(platform_share_minor>=0),
  policy_version TEXT NOT NULL,
  reconciliation_status TEXT NOT NULL
    CHECK(reconciliation_status IN ('estimated','awaiting_funds','verified','ledger_posted','reversed')),
  advertiser_statement_ref TEXT NOT NULL DEFAULT '',
  reverses_statement_id TEXT REFERENCES creator_ad_revenue_statements(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(creator_id,period_start,period_end,version),
  CHECK(period_start<period_end),
  CHECK(advertiser_gross_minor=provider_fee_minor+tax_withheld_minor+reserve_minor+creator_share_minor+platform_share_minor)
);
CREATE INDEX IF NOT EXISTS idx_creator_ad_statements_creator_period
  ON creator_ad_revenue_statements(creator_id,period_start DESC,created_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_ad_revenue_statements_no_update
  BEFORE UPDATE ON creator_ad_revenue_statements
  BEGIN SELECT RAISE(ABORT,'creator ad revenue statements are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_ad_revenue_statements_no_delete
  BEFORE DELETE ON creator_ad_revenue_statements
  BEGIN SELECT RAISE(ABORT,'creator ad revenue statements are immutable'); END;
