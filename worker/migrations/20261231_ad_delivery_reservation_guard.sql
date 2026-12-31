-- Defense in depth: an active placement must be backed by a live campaign budget reservation.
CREATE TRIGGER IF NOT EXISTS ad_placement_active_requires_reserved_budget
  BEFORE INSERT ON ad_placements
  WHEN NEW.status='active' AND NOT EXISTS(
    SELECT 1 FROM ad_campaign_budget_reservations r
    WHERE r.campaign_id=NEW.campaign_id AND r.status='reserved'
  )
  BEGIN SELECT RAISE(ABORT,'active ad placement requires a reserved campaign budget'); END;

CREATE TRIGGER IF NOT EXISTS ad_placement_update_active_requires_reserved_budget
  BEFORE UPDATE OF status,campaign_id ON ad_placements
  WHEN NEW.status='active' AND NOT EXISTS(
    SELECT 1 FROM ad_campaign_budget_reservations r
    WHERE r.campaign_id=NEW.campaign_id AND r.status='reserved'
  )
  BEGIN SELECT RAISE(ABORT,'active ad placement requires a reserved campaign budget'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_budget_release_pauses_placements
  AFTER UPDATE OF status ON ad_campaign_budget_reservations
  WHEN NEW.status='released' AND OLD.status='reserved'
  BEGIN
    UPDATE ad_placements SET status='paused',updated_at=CURRENT_TIMESTAMP
    WHERE campaign_id=NEW.campaign_id AND status='active';
  END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_status_change_pauses_placements
  AFTER UPDATE OF status ON ad_campaigns
  WHEN NEW.status<>'approved' AND OLD.status='approved'
  BEGIN
    UPDATE ad_placements SET status='paused',updated_at=CURRENT_TIMESTAMP
    WHERE campaign_id=NEW.id AND status='active';
  END;

CREATE TRIGGER IF NOT EXISTS ad_creative_status_change_pauses_placements
  AFTER UPDATE OF status ON ad_creatives
  WHEN NEW.status<>'approved' AND OLD.status='approved'
  BEGIN
    UPDATE ad_placements SET status='paused',updated_at=CURRENT_TIMESTAMP
    WHERE creative_id=NEW.id AND status='active';
  END;

CREATE TRIGGER IF NOT EXISTS advertiser_status_change_pauses_placements
  AFTER UPDATE OF status ON advertiser_accounts
  WHEN NEW.status<>'active' AND OLD.status='active'
  BEGIN
    UPDATE ad_placements SET status='paused',updated_at=CURRENT_TIMESTAMP
    WHERE campaign_id IN (SELECT id FROM ad_campaigns WHERE advertiser_id=NEW.id)
      AND status='active';
  END;
