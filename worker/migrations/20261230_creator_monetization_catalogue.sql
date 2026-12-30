-- Blueski creator monetization catalogue and profile wallet read model.
-- Additive only: does not rewrite existing accounts, Blogger ownership or creator journals.
PRAGMA foreign_keys = ON;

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

CREATE TABLE IF NOT EXISTS creator_monetization_content (
  content_key TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK(source_type IN ('blogger','native','youtube')),
  content_type TEXT NOT NULL CHECK(content_type IN ('article','video')),
  source_id TEXT NOT NULL,
  content_title TEXT NOT NULL DEFAULT '',
  source_updated_at TEXT NOT NULL,
  eligibility_state TEXT NOT NULL DEFAULT 'pending_review'
    CHECK(eligibility_state IN ('pending_review','eligible','active','limited','paused','ineligible','removed')),
  creator_enabled INTEGER NOT NULL DEFAULT 1 CHECK(creator_enabled IN (0,1)),
  rights_attested_at TEXT,
  rights_verified_at TEXT,
  policy_reviewed_at TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  eligibility_reason TEXT NOT NULL DEFAULT 'awaiting_policy_and_rights_review',
  last_catalogued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(source_type,source_id)
);
CREATE INDEX IF NOT EXISTS idx_creator_monetization_content_owner
  ON creator_monetization_content(owner_id,eligibility_state,content_type,last_catalogued_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_monetization_content_state
  ON creator_monetization_content(eligibility_state,content_type,last_catalogued_at DESC);

CREATE TABLE IF NOT EXISTS creator_monetization_audit (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  content_key TEXT REFERENCES creator_monetization_content(content_key) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK(action IN ('terms_accepted','creator_enabled','creator_disabled','content_enabled','content_disabled','source_removed','rights_attested','rights_withdrawn','reviewed')),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_monetization_audit_creator
  ON creator_monetization_audit(creator_id,created_at DESC);

CREATE TRIGGER IF NOT EXISTS creator_monetization_audit_no_update
  BEFORE UPDATE ON creator_monetization_audit BEGIN
    SELECT RAISE(ABORT,'creator monetization audit is append-only');
  END;
CREATE TRIGGER IF NOT EXISTS creator_monetization_audit_no_delete
  BEFORE DELETE ON creator_monetization_audit BEGIN
    SELECT RAISE(ABORT,'creator monetization audit is append-only');
  END;
