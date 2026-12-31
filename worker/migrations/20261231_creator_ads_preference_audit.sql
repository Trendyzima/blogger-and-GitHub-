-- Append-only audit trail for the creator's separate advertising opt-in.
-- The existing catalogue migration already provides ads_enabled; this migration adds
-- a dedicated audit stream without rebuilding or rewriting existing creator records.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS creator_ads_preference_audit (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK(action IN ('ads_enabled','ads_disabled')),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_creator_ads_preference_audit_creator
  ON creator_ads_preference_audit(creator_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_ads_preference_audit_no_update
  BEFORE UPDATE ON creator_ads_preference_audit BEGIN
    SELECT RAISE(ABORT,'creator ads preference audit is append-only');
  END;
CREATE TRIGGER IF NOT EXISTS creator_ads_preference_audit_no_delete
  BEFORE DELETE ON creator_ads_preference_audit BEGIN
    SELECT RAISE(ABORT,'creator ads preference audit is append-only');
  END;
