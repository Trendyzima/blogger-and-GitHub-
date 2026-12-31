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
