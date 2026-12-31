-- Advertiser-selected pricing is fixed once a campaign enters moderation.
CREATE TABLE IF NOT EXISTS ad_campaign_pricing (
  campaign_id TEXT PRIMARY KEY REFERENCES ad_campaigns(id) ON DELETE RESTRICT,
  unit_rate_minor INTEGER NOT NULL CHECK(unit_rate_minor BETWEEN 1 AND 1000000000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TRIGGER IF NOT EXISTS ad_campaign_insert_requires_pricing
  BEFORE INSERT ON ad_campaigns
  WHEN NEW.status IN ('pending_review','approved') AND NOT EXISTS(
    SELECT 1 FROM ad_campaign_pricing p WHERE p.campaign_id=NEW.id AND p.unit_rate_minor>0
  )
  BEGIN SELECT RAISE(ABORT,'campaign pricing must be set before review or approval'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_status_requires_pricing
  BEFORE UPDATE OF status ON ad_campaigns
  WHEN NEW.status IN ('pending_review','approved') AND NOT EXISTS(
    SELECT 1 FROM ad_campaign_pricing p WHERE p.campaign_id=NEW.id AND p.unit_rate_minor>0
  )
  BEGIN SELECT RAISE(ABORT,'campaign pricing must be set before review or approval'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_pricing_immutable_after_submission
  BEFORE UPDATE OF unit_rate_minor ON ad_campaign_pricing
  WHEN (SELECT status FROM ad_campaigns WHERE id=OLD.campaign_id) NOT IN ('draft','rejected')
       AND NEW.unit_rate_minor<>OLD.unit_rate_minor
  BEGIN SELECT RAISE(ABORT,'campaign pricing is immutable after submission'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_pricing_no_delete
  BEFORE DELETE ON ad_campaign_pricing
  BEGIN SELECT RAISE(ABORT,'campaign pricing is immutable'); END;

CREATE INDEX IF NOT EXISTS ad_campaign_pricing_updated_idx
  ON ad_campaign_pricing(updated_at DESC);
