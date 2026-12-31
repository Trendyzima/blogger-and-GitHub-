-- Campaign budget encumbrances backed by verified, posted advertiser funding.
-- Reservations are commitments, not ad spend; placements remain paused.
CREATE TABLE IF NOT EXISTS ad_campaign_budget_reservations (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL UNIQUE REFERENCES ad_campaigns(id) ON DELETE RESTRICT,
  advertiser_id TEXT NOT NULL REFERENCES advertiser_accounts(id) ON DELETE RESTRICT,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','released')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  release_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  released_at TEXT,
  CHECK((status='reserved' AND release_reason='' AND released_at IS NULL) OR (status='released' AND length(trim(release_reason))>0 AND released_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_ad_campaign_budget_reservations_advertiser
  ON ad_campaign_budget_reservations(advertiser_id,status,created_at DESC);

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservation_source_guard
  BEFORE INSERT ON ad_campaign_budget_reservations
  WHEN NOT EXISTS(
    SELECT 1 FROM ad_campaigns c
    JOIN advertiser_accounts a ON a.id=c.advertiser_id
    WHERE c.id=NEW.campaign_id AND c.advertiser_id=NEW.advertiser_id
      AND c.status='approved' AND c.total_budget_minor=NEW.amount_minor
      AND c.currency=NEW.currency AND a.status='active' AND a.currency=NEW.currency
  )
  BEGIN SELECT RAISE(ABORT,'campaign budget reservation requires an approved campaign and active matching advertiser'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservation_funds_guard_insert
  BEFORE INSERT ON ad_campaign_budget_reservations
  WHEN NEW.status='reserved' AND NEW.amount_minor > (
    COALESCE((
      SELECT SUM(l.credit_minor-l.debit_minor)
      FROM creator_economic_accounts a
      JOIN creator_economic_journal_lines l ON l.account_id=a.id
      JOIN creator_economic_journals j ON j.id=l.journal_id AND j.status='posted'
      WHERE a.owner_type='advertiser' AND a.owner_id=NEW.advertiser_id
        AND a.account_code='advertiser_funds_liability' AND a.currency=NEW.currency
    ),0) -
    COALESCE((
      SELECT SUM(r.amount_minor)
      FROM ad_campaign_budget_reservations r
      WHERE r.advertiser_id=NEW.advertiser_id AND r.currency=NEW.currency AND r.status='reserved'
    ),0)
  )
  BEGIN SELECT RAISE(ABORT,'advertiser has insufficient unreserved verified funds for this campaign budget'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservation_source_guard_update
  BEFORE UPDATE OF status ON ad_campaign_budget_reservations
  WHEN NEW.status='reserved' AND NOT EXISTS(
    SELECT 1 FROM ad_campaigns c
    JOIN advertiser_accounts a ON a.id=c.advertiser_id
    WHERE c.id=NEW.campaign_id AND c.advertiser_id=NEW.advertiser_id
      AND c.status='approved' AND c.total_budget_minor=NEW.amount_minor
      AND c.currency=NEW.currency AND a.status='active' AND a.currency=NEW.currency
  )
  BEGIN SELECT RAISE(ABORT,'campaign budget reservation can only be restored for an approved campaign and active advertiser'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservation_funds_guard_update
  BEFORE UPDATE OF status ON ad_campaign_budget_reservations
  WHEN OLD.status='released' AND NEW.status='reserved' AND NEW.amount_minor > (
    COALESCE((
      SELECT SUM(l.credit_minor-l.debit_minor)
      FROM creator_economic_accounts a
      JOIN creator_economic_journal_lines l ON l.account_id=a.id
      JOIN creator_economic_journals j ON j.id=l.journal_id AND j.status='posted'
      WHERE a.owner_type='advertiser' AND a.owner_id=NEW.advertiser_id
        AND a.account_code='advertiser_funds_liability' AND a.currency=NEW.currency
    ),0) -
    COALESCE((
      SELECT SUM(r.amount_minor)
      FROM ad_campaign_budget_reservations r
      WHERE r.advertiser_id=NEW.advertiser_id AND r.currency=NEW.currency
        AND r.status='reserved' AND r.id<>NEW.id
    ),0)
  )
  BEGIN SELECT RAISE(ABORT,'advertiser has insufficient unreserved verified funds to resume this campaign'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservation_terms_immutable
  BEFORE UPDATE OF campaign_id,advertiser_id,amount_minor,currency,idempotency_key
  ON ad_campaign_budget_reservations
  BEGIN SELECT RAISE(ABORT,'campaign budget reservation terms are immutable'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservation_state_guard
  BEFORE UPDATE OF status ON ad_campaign_budget_reservations
  WHEN NOT ((OLD.status='reserved' AND NEW.status='released') OR (OLD.status='released' AND NEW.status='reserved'))
  BEGIN SELECT RAISE(ABORT,'invalid campaign budget reservation state transition'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservation_release_metadata
  BEFORE UPDATE OF status ON ad_campaign_budget_reservations
  WHEN (NEW.status='released' AND (length(trim(NEW.release_reason))=0 OR NEW.released_at IS NULL))
    OR (NEW.status='reserved' AND (NEW.release_reason<>'' OR NEW.released_at IS NOT NULL))
  BEGIN SELECT RAISE(ABORT,'campaign budget reservation release metadata is invalid'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_reservations_no_delete
  BEFORE DELETE ON ad_campaign_budget_reservations
  BEGIN SELECT RAISE(ABORT,'campaign budget reservation history is retained'); END;

CREATE VIEW IF NOT EXISTS ad_campaign_budget_balances AS
  SELECT r.campaign_id,r.advertiser_id,r.currency,r.amount_minor,
    CASE WHEN r.status='reserved' THEN r.amount_minor ELSE 0 END AS reserved_minor,
    CASE WHEN r.status='released' THEN r.amount_minor ELSE 0 END AS released_minor,
    r.status,r.created_at,r.updated_at,r.released_at
  FROM ad_campaign_budget_reservations r;
