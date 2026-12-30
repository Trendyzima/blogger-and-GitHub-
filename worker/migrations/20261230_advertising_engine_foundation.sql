-- Blueski advertising marketplace and source-aware accounting foundation.
-- Additive, empty-by-default structures only. No campaigns, funding, ad delivery,
-- creator earnings, withdrawals or production D1 changes are activated by this migration.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS advertiser_accounts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  legal_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  region_code TEXT NOT NULL DEFAULT 'KE' CHECK(length(region_code)=2),
  currency TEXT NOT NULL DEFAULT 'KES' CHECK(currency IN ('KES','USD')),
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK(status IN ('pending_review','active','restricted','suspended','rejected')),
  verification_policy_version TEXT NOT NULL DEFAULT '',
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(length(trim(legal_name)) BETWEEN 2 AND 180),
  CHECK(length(trim(display_name)) BETWEEN 2 AND 80)
);
CREATE INDEX IF NOT EXISTS idx_advertiser_accounts_owner
  ON advertiser_accounts(owner_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_advertiser_accounts_review
  ON advertiser_accounts(status,region_code,created_at ASC);
CREATE TRIGGER IF NOT EXISTS advertiser_accounts_currency_is_immutable
  BEFORE UPDATE OF currency ON advertiser_accounts
  WHEN NEW.currency<>OLD.currency
  BEGIN SELECT RAISE(ABORT,'advertiser account currency is immutable after creation'); END;
CREATE TRIGGER IF NOT EXISTS advertiser_accounts_active_requires_verification
  BEFORE INSERT ON advertiser_accounts
  WHEN NEW.status='active' AND (
    NEW.verified_at IS NULL OR length(trim(NEW.verification_policy_version))=0
  )
  BEGIN SELECT RAISE(ABORT,'active advertiser accounts require verified identity and a policy version'); END;
CREATE TRIGGER IF NOT EXISTS advertiser_accounts_active_update_requires_verification
  BEFORE UPDATE OF status,verified_at,verification_policy_version ON advertiser_accounts
  WHEN NEW.status='active' AND (
    NEW.verified_at IS NULL OR length(trim(NEW.verification_policy_version))=0
  )
  BEGIN SELECT RAISE(ABORT,'active advertiser accounts require verified identity and a policy version'); END;


-- Funding rows are immutable provider/reconciliation events, not a mutable balance.
-- A campaign can spend only after a separately verified funding event is ledger-posted.
CREATE TABLE IF NOT EXISTS advertiser_funding_events (
  id TEXT PRIMARY KEY,
  advertiser_id TEXT NOT NULL REFERENCES advertiser_accounts(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK(provider IN ('mpesa','bank_transfer','manual_reconciliation')),
  provider_reference TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('funding_intent','funds_confirmed','funds_rejected','funds_reversed')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  reconciliation_reference TEXT NOT NULL DEFAULT '',
  policy_version TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider,provider_reference,event_type),
  CHECK((currency='KES' AND amount_minor%1=0) OR currency='USD')
);
CREATE INDEX IF NOT EXISTS idx_advertiser_funding_account_time
  ON advertiser_funding_events(advertiser_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS advertiser_funding_currency_matches_account
  BEFORE INSERT ON advertiser_funding_events
  WHEN NOT EXISTS(
    SELECT 1 FROM advertiser_accounts a
    WHERE a.id=NEW.advertiser_id AND a.currency=NEW.currency
  )
  BEGIN SELECT RAISE(ABORT,'advertiser funding currency must match the advertiser account'); END;
CREATE TRIGGER IF NOT EXISTS advertiser_funding_confirmed_requires_reconciliation
  BEFORE INSERT ON advertiser_funding_events
  WHEN NEW.event_type='funds_confirmed' AND (
    length(trim(NEW.reconciliation_reference))=0 OR NOT EXISTS(
      SELECT 1 FROM advertiser_accounts a
      WHERE a.id=NEW.advertiser_id AND a.status='active'
    )
  )
  BEGIN SELECT RAISE(ABORT,'confirmed advertiser funding requires an active verified advertiser and reconciliation reference'); END;
CREATE TRIGGER IF NOT EXISTS advertiser_funding_events_no_update
  BEFORE UPDATE ON advertiser_funding_events BEGIN
    SELECT RAISE(ABORT,'advertiser funding events are immutable');
  END;
CREATE TRIGGER IF NOT EXISTS advertiser_funding_events_no_delete
  BEFORE DELETE ON advertiser_funding_events BEGIN
    SELECT RAISE(ABORT,'advertiser funding events are immutable');
  END;


CREATE TABLE IF NOT EXISTS advertising_moderation_events (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK(target_type IN ('advertiser','campaign','creative')),
  target_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK(action IN ('submitted','approved','rejected','paused','resumed','removed','reinstated')),
  reason_code TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  evidence_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_advertising_moderation_target
  ON advertising_moderation_events(target_type,target_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS advertising_moderation_events_no_update
  BEFORE UPDATE ON advertising_moderation_events BEGIN
    SELECT RAISE(ABORT,'advertising moderation history is append-only');
  END;
CREATE TRIGGER IF NOT EXISTS advertising_moderation_events_no_delete
  BEFORE DELETE ON advertising_moderation_events BEGIN
    SELECT RAISE(ABORT,'advertising moderation history is append-only');
  END;

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id TEXT PRIMARY KEY,
  advertiser_id TEXT NOT NULL REFERENCES advertiser_accounts(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  objective TEXT NOT NULL CHECK(objective IN ('reach','video_views','traffic','engagement')),
  billing_model TEXT NOT NULL CHECK(billing_model IN ('CPM','CPV','CPC')),
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  total_budget_minor INTEGER NOT NULL CHECK(total_budget_minor>0),
  daily_budget_minor INTEGER NOT NULL CHECK(daily_budget_minor>0 AND daily_budget_minor<=total_budget_minor),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','pending_review','approved','paused','ended','rejected')),
  starts_at TEXT,
  ends_at TEXT,
  targeting_json TEXT NOT NULL DEFAULT '{}',
  policy_version TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(length(trim(name)) BETWEEN 2 AND 120),
  CHECK(starts_at IS NULL OR ends_at IS NULL OR starts_at<ends_at)
);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_advertiser
  ON ad_campaigns(advertiser_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_delivery
  ON ad_campaigns(status,starts_at,ends_at);
CREATE TRIGGER IF NOT EXISTS ad_campaign_approval_requires_review
  BEFORE INSERT ON ad_campaigns
  WHEN NEW.status='approved' AND (
    NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL OR length(trim(NEW.policy_version))=0
  )
  BEGIN SELECT RAISE(ABORT,'approved campaigns require a reviewer, review timestamp and policy version'); END;
CREATE TRIGGER IF NOT EXISTS ad_campaign_approval_update_requires_review
  BEFORE UPDATE OF status,reviewed_by,reviewed_at,policy_version ON ad_campaigns
  WHEN NEW.status='approved' AND (
    NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL OR length(trim(NEW.policy_version))=0
  )
  BEGIN SELECT RAISE(ABORT,'approved campaigns require a reviewer, review timestamp and policy version'); END;

CREATE TRIGGER IF NOT EXISTS ad_campaign_currency_matches_advertiser
  BEFORE INSERT ON ad_campaigns
  WHEN NOT EXISTS(
    SELECT 1 FROM advertiser_accounts a
    WHERE a.id=NEW.advertiser_id AND a.currency=NEW.currency
  )
  BEGIN SELECT RAISE(ABORT,'campaign currency must match its advertiser account'); END;
CREATE TRIGGER IF NOT EXISTS ad_campaign_currency_update_matches_advertiser
  BEFORE UPDATE OF advertiser_id,currency ON ad_campaigns
  WHEN NOT EXISTS(
    SELECT 1 FROM advertiser_accounts a
    WHERE a.id=NEW.advertiser_id AND a.currency=NEW.currency
  )
  BEGIN SELECT RAISE(ABORT,'campaign currency must match its advertiser account'); END;


CREATE TABLE IF NOT EXISTS ad_creatives (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id) ON DELETE RESTRICT,
  format TEXT NOT NULL CHECK(format IN ('image','video','carousel','text')),
  headline TEXT NOT NULL,
  body_text TEXT NOT NULL DEFAULT '',
  media_source TEXT NOT NULL CHECK(media_source IN ('advertiser_upload','blogger_owned')),
  media_reference TEXT NOT NULL DEFAULT '',
  media_sha256 TEXT NOT NULL DEFAULT '',
  landing_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK(status IN ('pending_review','approved','rejected','paused','removed')),
  policy_version TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(length(trim(headline)) BETWEEN 2 AND 120),
  CHECK(landing_url IS NULL OR (substr(landing_url,1,8)='https://' AND length(landing_url)<=2048)),
  CHECK(media_sha256='' OR length(media_sha256)=64)
);
CREATE INDEX IF NOT EXISTS idx_ad_creatives_campaign
  ON ad_creatives(campaign_id,status,created_at DESC);
CREATE TRIGGER IF NOT EXISTS ad_creative_approval_requires_review
  BEFORE INSERT ON ad_creatives
  WHEN NEW.status='approved' AND (
    NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL OR length(trim(NEW.policy_version))=0
  )
  BEGIN SELECT RAISE(ABORT,'approved creatives require a reviewer, review timestamp and policy version'); END;
CREATE TRIGGER IF NOT EXISTS ad_creative_approval_update_requires_review
  BEFORE UPDATE OF status,reviewed_by,reviewed_at,policy_version ON ad_creatives
  WHEN NEW.status='approved' AND (
    NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL OR length(trim(NEW.policy_version))=0
  )
  BEGIN SELECT RAISE(ABORT,'approved creatives require a reviewer, review timestamp and policy version'); END;


CREATE TABLE IF NOT EXISTS ad_placements (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id) ON DELETE RESTRICT,
  creative_id TEXT NOT NULL REFERENCES ad_creatives(id) ON DELETE RESTRICT,
  placement_kind TEXT NOT NULL CHECK(placement_kind IN ('feed','short_video','video')),
  status TEXT NOT NULL DEFAULT 'paused' CHECK(status IN ('paused','active','ended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_id,creative_id,placement_kind)
);
CREATE INDEX IF NOT EXISTS idx_ad_placements_delivery
  ON ad_placements(status,placement_kind,campaign_id);
CREATE TRIGGER IF NOT EXISTS ad_placement_active_requires_approved_assets
  BEFORE INSERT ON ad_placements
  WHEN NEW.status='active' AND NOT EXISTS(
    SELECT 1 FROM ad_campaigns c
    JOIN advertiser_accounts a ON a.id=c.advertiser_id
    JOIN ad_creatives cr ON cr.id=NEW.creative_id AND cr.campaign_id=c.id
    WHERE c.id=NEW.campaign_id AND c.status='approved'
      AND cr.status='approved' AND a.status='active'
  )
  BEGIN SELECT RAISE(ABORT,'active ad placement requires an active advertiser and approved campaign and creative'); END;
CREATE TRIGGER IF NOT EXISTS ad_placement_update_active_requires_approved_assets
  BEFORE UPDATE OF status,campaign_id,creative_id ON ad_placements
  WHEN NEW.status='active' AND NOT EXISTS(
    SELECT 1 FROM ad_campaigns c
    JOIN advertiser_accounts a ON a.id=c.advertiser_id
    JOIN ad_creatives cr ON cr.id=NEW.creative_id AND cr.campaign_id=c.id
    WHERE c.id=NEW.campaign_id AND c.status='approved'
      AND cr.status='approved' AND a.status='active'
  )
  BEGIN SELECT RAISE(ABORT,'active ad placement requires an active advertiser and approved campaign and creative'); END;

-- Server-verified signed delivery events. No raw viewer identity or client-supplied
-- price/earnings is stored. The keyed hashes are dedupe and abuse-control material.
CREATE TABLE IF NOT EXISTS ad_delivery_events (
  id TEXT PRIMARY KEY,
  event_key_hash TEXT NOT NULL UNIQUE CHECK(length(event_key_hash)=64),
  event_nonce_hash TEXT NOT NULL UNIQUE CHECK(length(event_nonce_hash)=64),
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id) ON DELETE RESTRICT,
  creative_id TEXT NOT NULL REFERENCES ad_creatives(id) ON DELETE RESTRICT,
  placement_id TEXT NOT NULL REFERENCES ad_placements(id) ON DELETE RESTRICT,
  creator_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  content_key TEXT REFERENCES creator_monetization_content(content_key) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK(event_type IN ('impression','view','click')),
  viewable_ms INTEGER NOT NULL DEFAULT 0 CHECK(viewable_ms BETWEEN 0 AND 600000),
  visible_ratio_bp INTEGER NOT NULL DEFAULT 0 CHECK(visible_ratio_bp BETWEEN 0 AND 10000),
  viewer_session_hash TEXT NOT NULL DEFAULT '' CHECK(viewer_session_hash='' OR length(viewer_session_hash)=64),
  signature_key_id TEXT NOT NULL,
  signature_verified_at TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  policy_version TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_campaign_time
  ON ad_delivery_events(campaign_id,event_type,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_creator_time
  ON ad_delivery_events(creator_id,event_type,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_content_time
  ON ad_delivery_events(content_key,event_type,occurred_at DESC);
CREATE TRIGGER IF NOT EXISTS ad_delivery_requires_approved_campaign
  BEFORE INSERT ON ad_delivery_events
  WHEN NOT EXISTS(
    SELECT 1 FROM ad_campaigns c
    JOIN advertiser_accounts a ON a.id=c.advertiser_id
    JOIN ad_creatives cr ON cr.id=NEW.creative_id AND cr.campaign_id=c.id
    JOIN ad_placements p ON p.id=NEW.placement_id
      AND p.campaign_id=c.id AND p.creative_id=cr.id
    WHERE c.id=NEW.campaign_id AND c.status='approved' AND cr.status='approved'
      AND p.status='active' AND a.status='active'
      AND (c.starts_at IS NULL OR NEW.occurred_at>=c.starts_at)
      AND (c.ends_at IS NULL OR NEW.occurred_at<c.ends_at)
  )
  BEGIN SELECT RAISE(ABORT,'ad delivery requires an active advertiser and approved, in-window campaign assets'); END;
CREATE TRIGGER IF NOT EXISTS ad_delivery_creator_revenue_requires_opt_in
  BEFORE INSERT ON ad_delivery_events
  WHEN NEW.creator_id IS NOT NULL OR NEW.content_key IS NOT NULL
  BEGIN
    SELECT CASE WHEN NEW.creator_id IS NULL OR NEW.content_key IS NULL OR NOT EXISTS(
      SELECT 1 FROM creator_monetization_content mc
      JOIN creator_monetization_settings ms ON ms.creator_id=mc.owner_id
      JOIN creator_program_enrollments pe ON pe.creator_id=mc.owner_id
      WHERE mc.content_key=NEW.content_key AND mc.owner_id=NEW.creator_id
        AND mc.eligibility_state IN ('eligible','active') AND mc.creator_enabled=1
        AND mc.rights_attested_at IS NOT NULL AND mc.rights_verified_at IS NOT NULL
        AND mc.policy_reviewed_at IS NOT NULL
        AND ms.enabled=1 AND ms.ads_enabled=1
        AND length(trim(ms.terms_version))>0 AND ms.terms_accepted_at IS NOT NULL
        AND pe.status='eligible' AND pe.age_verified=1
        AND pe.identity_verified=1 AND pe.payee_verified=1
    ) THEN RAISE(ABORT,'creator ad revenue requires verified program eligibility, rights and explicit ads opt-in') END;
  END;
CREATE TRIGGER IF NOT EXISTS ad_delivery_events_no_update
  BEFORE UPDATE ON ad_delivery_events BEGIN
    SELECT RAISE(ABORT,'ad delivery events are immutable');
  END;
CREATE TRIGGER IF NOT EXISTS ad_delivery_events_no_delete
  BEFORE DELETE ON ad_delivery_events BEGIN
    SELECT RAISE(ABORT,'ad delivery events are immutable');
  END;

CREATE TABLE IF NOT EXISTS ad_delivery_decisions (
  id TEXT PRIMARY KEY,
  delivery_event_id TEXT NOT NULL UNIQUE REFERENCES ad_delivery_events(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK(decision IN ('qualified','rejected','held')),
  reason_code TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_decisions_queue
  ON ad_delivery_decisions(decision,decided_at DESC);
CREATE TRIGGER IF NOT EXISTS ad_delivery_qualified_requires_signature
  BEFORE INSERT ON ad_delivery_decisions
  WHEN NEW.decision='qualified' AND NOT EXISTS(
    SELECT 1 FROM ad_delivery_events e
    WHERE e.id=NEW.delivery_event_id AND e.signature_verified_at IS NOT NULL
  )
  BEGIN SELECT RAISE(ABORT,'qualified ad delivery requires a verified signed event'); END;
CREATE TRIGGER IF NOT EXISTS ad_delivery_decisions_no_update
  BEFORE UPDATE ON ad_delivery_decisions BEGIN
    SELECT RAISE(ABORT,'ad delivery decisions are append-only');
  END;
CREATE TRIGGER IF NOT EXISTS ad_delivery_decisions_no_delete
  BEFORE DELETE ON ad_delivery_decisions BEGIN
    SELECT RAISE(ABORT,'ad delivery decisions are append-only');
  END;

CREATE TABLE IF NOT EXISTS advertiser_billing_statements (
  id TEXT PRIMARY KEY,
  advertiser_id TEXT NOT NULL REFERENCES advertiser_accounts(id) ON DELETE RESTRICT,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>0),
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  qualified_impressions INTEGER NOT NULL CHECK(qualified_impressions>=0),
  qualified_views INTEGER NOT NULL CHECK(qualified_views>=0),
  qualified_clicks INTEGER NOT NULL CHECK(qualified_clicks>=0),
  gross_charge_minor INTEGER NOT NULL CHECK(gross_charge_minor>=0),
  policy_version TEXT NOT NULL,
  reconciliation_status TEXT NOT NULL
    CHECK(reconciliation_status IN ('estimated','awaiting_funds','verified','ledger_posted','reversed')),
  provider_statement_reference TEXT NOT NULL DEFAULT '',
  reverses_statement_id TEXT REFERENCES advertiser_billing_statements(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(advertiser_id,period_start,period_end,version),
  CHECK(period_start<period_end)
);
CREATE INDEX IF NOT EXISTS idx_advertiser_statements_period
  ON advertiser_billing_statements(advertiser_id,period_start DESC,created_at DESC);
CREATE TRIGGER IF NOT EXISTS advertiser_billing_currency_matches_account
  BEFORE INSERT ON advertiser_billing_statements
  WHEN NOT EXISTS(
    SELECT 1 FROM advertiser_accounts a
    WHERE a.id=NEW.advertiser_id AND a.currency=NEW.currency
  )
  BEGIN SELECT RAISE(ABORT,'advertiser billing currency must match the advertiser account'); END;

CREATE TRIGGER IF NOT EXISTS advertiser_billing_statements_no_update
  BEFORE UPDATE ON advertiser_billing_statements BEGIN
    SELECT RAISE(ABORT,'advertiser billing statements are immutable');
  END;
CREATE TRIGGER IF NOT EXISTS advertiser_billing_statements_no_delete
  BEFORE DELETE ON advertiser_billing_statements BEGIN
    SELECT RAISE(ABORT,'advertiser billing statements are immutable');
  END;

-- Source-aware accounting is separate from the legacy supporter-payment journal,
-- whose creator_journals.transaction_id is intentionally NOT generalized by a
-- destructive rewrite. Amounts are integer minor units; every posted journal balances.
CREATE TABLE IF NOT EXISTS creator_economic_accounts (
  id TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL CHECK(owner_type IN ('platform','advertiser','creator','provider','tax_authority')),
  owner_id TEXT NOT NULL DEFAULT '',
  account_code TEXT NOT NULL CHECK(account_code IN (
    'payment_clearing','advertiser_funds_liability','creator_ad_payable',
    'platform_ad_revenue','provider_fee_payable','tax_withheld_payable',
    'creator_reserve_payable','advertiser_refund_payable','creator_cash_clearing',
    'platform_cash_clearing','invalid_traffic_expense'
  )),
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  normal_balance TEXT NOT NULL CHECK(normal_balance IN ('debit','credit')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner_type,owner_id,account_code,currency)
);
CREATE INDEX IF NOT EXISTS idx_creator_economic_accounts_owner
  ON creator_economic_accounts(owner_type,owner_id,account_code,currency);

CREATE TRIGGER IF NOT EXISTS creator_economic_accounts_no_update
  BEFORE UPDATE ON creator_economic_accounts BEGIN
    SELECT RAISE(ABORT,'economic account chart is immutable');
  END;
CREATE TRIGGER IF NOT EXISTS creator_economic_accounts_no_delete
  BEFORE DELETE ON creator_economic_accounts BEGIN
    SELECT RAISE(ABORT,'economic account chart is immutable');
  END;

CREATE TABLE IF NOT EXISTS creator_economic_journals (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK(source_type IN (
    'advertiser_funding','ad_delivery_settlement','advertiser_refund',
    'creator_payout','creator_payout_return','accounting_adjustment'
  )),
  source_id TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  description TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','posted')),
  reverses_journal_id TEXT REFERENCES creator_economic_journals(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  posted_at TEXT,
  UNIQUE(source_type,source_id),
  CHECK(length(trim(source_id))>0),
  CHECK(reverses_journal_id IS NULL OR reverses_journal_id<>id)
);
CREATE INDEX IF NOT EXISTS idx_creator_economic_journals_source
  ON creator_economic_journals(source_type,source_id);
CREATE INDEX IF NOT EXISTS idx_creator_economic_journals_posted
  ON creator_economic_journals(status,created_at DESC);


CREATE TABLE IF NOT EXISTS creator_ad_statement_reconciliations (
  id TEXT PRIMARY KEY,
  creator_statement_id TEXT NOT NULL REFERENCES creator_ad_revenue_statements(id) ON DELETE RESTRICT,
  advertiser_statement_id TEXT NOT NULL REFERENCES advertiser_billing_statements(id) ON DELETE RESTRICT,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK(version>0),
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  advertiser_gross_minor INTEGER NOT NULL CHECK(advertiser_gross_minor>=0),
  creator_share_minor INTEGER NOT NULL CHECK(creator_share_minor>=0 AND creator_share_minor<=advertiser_gross_minor),
  reconciliation_status TEXT NOT NULL
    CHECK(reconciliation_status IN ('awaiting_funds','verified','ledger_posted','reversed')),
  economic_journal_id TEXT UNIQUE REFERENCES creator_economic_journals(id) ON DELETE RESTRICT,
  reversal_journal_id TEXT UNIQUE REFERENCES creator_economic_journals(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  policy_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(creator_statement_id,advertiser_statement_id,version),
  CHECK((reconciliation_status='ledger_posted' AND economic_journal_id IS NOT NULL AND reversal_journal_id IS NULL)
    OR (reconciliation_status<>'ledger_posted' AND economic_journal_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_creator_ad_reconciliation_creator
  ON creator_ad_statement_reconciliations(creator_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_ad_statement_reconciliation_version_guard
  BEFORE INSERT ON creator_ad_statement_reconciliations
  WHEN NEW.version<>COALESCE((
    SELECT MAX(version)+1 FROM creator_ad_statement_reconciliations
    WHERE creator_statement_id=NEW.creator_statement_id
      AND advertiser_statement_id=NEW.advertiser_statement_id
  ),1)
  OR (NEW.version=1 AND NEW.reconciliation_status<>'awaiting_funds')
  OR (NEW.version>1 AND NOT EXISTS(
    SELECT 1 FROM creator_ad_statement_reconciliations previous
    WHERE previous.creator_statement_id=NEW.creator_statement_id
      AND previous.advertiser_statement_id=NEW.advertiser_statement_id
      AND previous.version=NEW.version-1
      AND (
        (previous.reconciliation_status='awaiting_funds' AND NEW.reconciliation_status IN ('verified','reversed'))
        OR (previous.reconciliation_status='verified' AND NEW.reconciliation_status IN ('ledger_posted','reversed'))
        OR (previous.reconciliation_status='ledger_posted' AND NEW.reconciliation_status='reversed')
        OR (previous.reconciliation_status='reversed' AND NEW.reconciliation_status='awaiting_funds')
      )
  ))
  BEGIN SELECT RAISE(ABORT,'reconciliation versions must follow the append-only funds, verification, posting and reversal state machine'); END;



CREATE TRIGGER IF NOT EXISTS creator_ad_statement_reconciliation_source_guard
  BEFORE INSERT ON creator_ad_statement_reconciliations
  WHEN NOT EXISTS(
    SELECT 1 FROM creator_ad_revenue_statements cs
    JOIN advertiser_billing_statements ab ON ab.id=NEW.advertiser_statement_id
    WHERE cs.id=NEW.creator_statement_id AND cs.creator_id=NEW.creator_id
      AND cs.currency=NEW.currency AND ab.currency=NEW.currency
      AND NEW.advertiser_gross_minor<=cs.advertiser_gross_minor-COALESCE((
        SELECT SUM(r.advertiser_gross_minor) FROM creator_ad_statement_reconciliations r
        WHERE r.creator_statement_id=cs.id AND r.reconciliation_status<>'reversed'
          AND NOT (r.creator_statement_id=NEW.creator_statement_id AND r.advertiser_statement_id=NEW.advertiser_statement_id)
          AND NOT EXISTS(
            SELECT 1 FROM creator_ad_statement_reconciliations newer
            WHERE newer.creator_statement_id=r.creator_statement_id
              AND newer.advertiser_statement_id=r.advertiser_statement_id
              AND newer.version>r.version
          )
      ),0)
      AND NEW.creator_share_minor<=cs.creator_share_minor-COALESCE((
        SELECT SUM(r.creator_share_minor) FROM creator_ad_statement_reconciliations r
        WHERE r.creator_statement_id=cs.id AND r.reconciliation_status<>'reversed'
          AND NOT (r.creator_statement_id=NEW.creator_statement_id AND r.advertiser_statement_id=NEW.advertiser_statement_id)
          AND NOT EXISTS(
            SELECT 1 FROM creator_ad_statement_reconciliations newer
            WHERE newer.creator_statement_id=r.creator_statement_id
              AND newer.advertiser_statement_id=r.advertiser_statement_id
              AND newer.version>r.version
          )
      ),0)
      AND NEW.advertiser_gross_minor<=ab.gross_charge_minor-COALESCE((
        SELECT SUM(r.advertiser_gross_minor) FROM creator_ad_statement_reconciliations r
        WHERE r.advertiser_statement_id=ab.id AND r.reconciliation_status<>'reversed'
          AND NOT (r.creator_statement_id=NEW.creator_statement_id AND r.advertiser_statement_id=NEW.advertiser_statement_id)
          AND NOT EXISTS(
            SELECT 1 FROM creator_ad_statement_reconciliations newer
            WHERE newer.creator_statement_id=r.creator_statement_id
              AND newer.advertiser_statement_id=r.advertiser_statement_id
              AND newer.version>r.version
          )
      ),0)
  )
  BEGIN SELECT RAISE(ABORT,'creator and advertiser statements do not reconcile'); END;
CREATE TRIGGER IF NOT EXISTS creator_ad_statement_reconciliation_journal_guard
  BEFORE INSERT ON creator_ad_statement_reconciliations
  WHEN NEW.reconciliation_status='ledger_posted' AND NOT EXISTS(
    SELECT 1 FROM creator_economic_journals j
    WHERE j.id=NEW.economic_journal_id AND j.status='posted'
      AND j.source_type='ad_delivery_settlement'
      AND j.source_id=NEW.id AND j.currency=NEW.currency
  )
  BEGIN SELECT RAISE(ABORT,'ledger-posted reconciliation requires its posted ad settlement journal'); END;
CREATE TRIGGER IF NOT EXISTS creator_ad_statement_reconciliations_no_update
  BEFORE UPDATE ON creator_ad_statement_reconciliations BEGIN
    SELECT RAISE(ABORT,'creator ad statement reconciliations are immutable');
  END;
CREATE TRIGGER IF NOT EXISTS creator_ad_statement_reconciliations_no_delete
  BEFORE DELETE ON creator_ad_statement_reconciliations BEGIN
    SELECT RAISE(ABORT,'creator ad statement reconciliations are immutable');
  END;

CREATE TABLE IF NOT EXISTS creator_economic_journal_lines (
  id TEXT PRIMARY KEY,
  journal_id TEXT NOT NULL REFERENCES creator_economic_journals(id) ON DELETE RESTRICT,
  account_id TEXT NOT NULL REFERENCES creator_economic_accounts(id) ON DELETE RESTRICT,
  currency TEXT NOT NULL CHECK(currency IN ('KES','USD')),
  debit_minor INTEGER NOT NULL DEFAULT 0 CHECK(debit_minor>=0),
  credit_minor INTEGER NOT NULL DEFAULT 0 CHECK(credit_minor>=0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(journal_id,account_id),
  CHECK((debit_minor>0 AND credit_minor=0) OR (credit_minor>0 AND debit_minor=0))
);
CREATE INDEX IF NOT EXISTS idx_creator_economic_lines_account
  ON creator_economic_journal_lines(account_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS creator_economic_journal_currency_locked_after_lines
  BEFORE UPDATE OF currency ON creator_economic_journals
  WHEN NEW.currency<>OLD.currency AND EXISTS(
    SELECT 1 FROM creator_economic_journal_lines l WHERE l.journal_id=OLD.id
  )
  BEGIN SELECT RAISE(ABORT,'economic journal currency cannot change after lines are recorded'); END;

CREATE TRIGGER IF NOT EXISTS creator_economic_line_currency_guard
  BEFORE INSERT ON creator_economic_journal_lines
  WHEN NOT EXISTS(
    SELECT 1 FROM creator_economic_accounts a
    JOIN creator_economic_journals j ON j.id=NEW.journal_id
    WHERE a.id=NEW.account_id AND a.currency=NEW.currency AND j.currency=NEW.currency
      AND j.status='draft'
  )
  BEGIN SELECT RAISE(ABORT,'economic journal line currency mismatch or journal is not draft'); END;

CREATE TRIGGER IF NOT EXISTS creator_economic_line_update_guard
  BEFORE UPDATE ON creator_economic_journal_lines
  WHEN NOT EXISTS(
    SELECT 1 FROM creator_economic_accounts a
    JOIN creator_economic_journals j ON j.id=NEW.journal_id
    WHERE a.id=NEW.account_id AND a.currency=NEW.currency
      AND j.currency=NEW.currency AND j.status='draft'
  )
  BEGIN SELECT RAISE(ABORT,'economic journal line currency mismatch or journal is not draft'); END;
CREATE TRIGGER IF NOT EXISTS creator_economic_line_no_insert_after_post
  BEFORE INSERT ON creator_economic_journal_lines
  WHEN (SELECT status FROM creator_economic_journals WHERE id=NEW.journal_id)='posted'
  BEGIN SELECT RAISE(ABORT,'posted economic journal lines are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_economic_line_no_update_after_post
  BEFORE UPDATE ON creator_economic_journal_lines
  WHEN (SELECT status FROM creator_economic_journals WHERE id=OLD.journal_id)='posted'
  BEGIN SELECT RAISE(ABORT,'posted economic journal lines are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_economic_line_no_delete_after_post
  BEFORE DELETE ON creator_economic_journal_lines
  WHEN (SELECT status FROM creator_economic_journals WHERE id=OLD.journal_id)='posted'
  BEGIN SELECT RAISE(ABORT,'posted economic journal lines are immutable'); END;

CREATE TRIGGER IF NOT EXISTS creator_ad_statement_reconciliation_reversal_guard
  BEFORE INSERT ON creator_ad_statement_reconciliations
  WHEN EXISTS(
    SELECT 1 FROM creator_ad_statement_reconciliations previous
    WHERE previous.creator_statement_id=NEW.creator_statement_id
      AND previous.advertiser_statement_id=NEW.advertiser_statement_id
      AND previous.version=NEW.version-1
      AND previous.reconciliation_status='ledger_posted'
  ) AND NOT EXISTS(
    SELECT 1 FROM creator_ad_statement_reconciliations previous
    JOIN creator_economic_journals reversal ON reversal.id=NEW.reversal_journal_id
    WHERE previous.creator_statement_id=NEW.creator_statement_id
      AND previous.advertiser_statement_id=NEW.advertiser_statement_id
      AND previous.version=NEW.version-1
      AND previous.reconciliation_status='ledger_posted'
      AND reversal.status='posted'
      AND reversal.source_type='accounting_adjustment'
      AND reversal.reverses_journal_id=previous.economic_journal_id
      AND reversal.currency=NEW.currency
      AND reversal.source_id=NEW.id
      AND NOT EXISTS(
        SELECT 1 FROM creator_economic_journal_lines original_line
        WHERE original_line.journal_id=previous.economic_journal_id
          AND NOT EXISTS(
            SELECT 1 FROM creator_economic_journal_lines reverse_line
            WHERE reverse_line.journal_id=reversal.id
              AND reverse_line.account_id=original_line.account_id
              AND reverse_line.currency=original_line.currency
              AND reverse_line.debit_minor=original_line.credit_minor
              AND reverse_line.credit_minor=original_line.debit_minor
          )
      )
      AND NOT EXISTS(
        SELECT 1 FROM creator_economic_journal_lines reverse_line
        WHERE reverse_line.journal_id=reversal.id
          AND NOT EXISTS(
            SELECT 1 FROM creator_economic_journal_lines original_line
            WHERE original_line.journal_id=previous.economic_journal_id
              AND original_line.account_id=reverse_line.account_id
              AND original_line.currency=reverse_line.currency
              AND original_line.debit_minor=reverse_line.credit_minor
              AND original_line.credit_minor=reverse_line.debit_minor
          )
      )
  )
  BEGIN SELECT RAISE(ABORT,'reversing a posted reconciliation requires a balanced posted journal that reverses its settlement'); END;

CREATE TRIGGER IF NOT EXISTS creator_ad_statement_reconciliation_no_unrelated_reversal
  BEFORE INSERT ON creator_ad_statement_reconciliations
  WHEN NEW.reversal_journal_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM creator_ad_statement_reconciliations previous
    JOIN creator_economic_journals reversal ON reversal.id=NEW.reversal_journal_id
    WHERE previous.creator_statement_id=NEW.creator_statement_id
      AND previous.advertiser_statement_id=NEW.advertiser_statement_id
      AND previous.version=NEW.version-1
      AND previous.reconciliation_status='ledger_posted'
      AND reversal.status='posted'
      AND reversal.source_type='accounting_adjustment'
      AND reversal.reverses_journal_id=previous.economic_journal_id
      AND reversal.currency=NEW.currency
      AND reversal.source_id=NEW.id
      AND NOT EXISTS(
        SELECT 1 FROM creator_economic_journal_lines original_line
        WHERE original_line.journal_id=previous.economic_journal_id
          AND NOT EXISTS(
            SELECT 1 FROM creator_economic_journal_lines reverse_line
            WHERE reverse_line.journal_id=reversal.id
              AND reverse_line.account_id=original_line.account_id
              AND reverse_line.currency=original_line.currency
              AND reverse_line.debit_minor=original_line.credit_minor
              AND reverse_line.credit_minor=original_line.debit_minor
          )
      )
      AND NOT EXISTS(
        SELECT 1 FROM creator_economic_journal_lines reverse_line
        WHERE reverse_line.journal_id=reversal.id
          AND NOT EXISTS(
            SELECT 1 FROM creator_economic_journal_lines original_line
            WHERE original_line.journal_id=previous.economic_journal_id
              AND original_line.account_id=reverse_line.account_id
              AND original_line.currency=reverse_line.currency
              AND original_line.debit_minor=reverse_line.credit_minor
              AND original_line.credit_minor=reverse_line.debit_minor
          )
      )
  )
  BEGIN SELECT RAISE(ABORT,'reversal journal must reverse the immediately preceding posted settlement'); END;

CREATE TRIGGER IF NOT EXISTS creator_economic_journal_post_guard
  BEFORE UPDATE OF status ON creator_economic_journals
  WHEN OLD.status='draft' AND NEW.status='posted'
  BEGIN
    SELECT CASE WHEN
      (SELECT COUNT(*) FROM creator_economic_journal_lines WHERE journal_id=OLD.id)<2
      OR
      (SELECT COALESCE(SUM(debit_minor),0) FROM creator_economic_journal_lines WHERE journal_id=OLD.id)
      <>
      (SELECT COALESCE(SUM(credit_minor),0) FROM creator_economic_journal_lines WHERE journal_id=OLD.id)
      OR NEW.posted_at IS NULL
      OR
      EXISTS(SELECT 1 FROM creator_economic_journal_lines WHERE journal_id=OLD.id AND currency<>NEW.currency)
    THEN RAISE(ABORT,'economic journal must have at least two currency-matched balanced lines before posting') END;
  END;
CREATE TRIGGER IF NOT EXISTS creator_economic_journal_no_update_after_post
  BEFORE UPDATE ON creator_economic_journals
  WHEN OLD.status='posted'
  BEGIN SELECT RAISE(ABORT,'posted economic journals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS creator_economic_journals_no_delete
  BEFORE DELETE ON creator_economic_journals BEGIN
    SELECT RAISE(ABORT,'economic journal history is append-only');
  END;

CREATE VIEW IF NOT EXISTS creator_economic_journal_balances AS
  SELECT j.id AS journal_id,j.source_type,j.source_id,j.currency,j.status,
    COALESCE(SUM(l.debit_minor),0) AS debit_total_minor,
    COALESCE(SUM(l.credit_minor),0) AS credit_total_minor,
    COUNT(l.id) AS line_count
  FROM creator_economic_journals j
  LEFT JOIN creator_economic_journal_lines l ON l.journal_id=j.id
  GROUP BY j.id,j.source_type,j.source_id,j.currency,j.status;
