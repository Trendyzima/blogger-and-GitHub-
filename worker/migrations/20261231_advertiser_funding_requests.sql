-- Durable advertiser M-Pesa checkout intents. Provider callbacks never mutate the
-- immutable advertiser_funding_events ledger; they reconcile this request row first.
CREATE TABLE IF NOT EXISTS advertiser_funding_requests (
  id TEXT PRIMARY KEY,
  advertiser_id TEXT NOT NULL REFERENCES advertiser_accounts(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL DEFAULT 'mpesa' CHECK(provider='mpesa'),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>=100 AND amount_minor%100=0),
  currency TEXT NOT NULL DEFAULT 'KES' CHECK(currency='KES'),
  phone TEXT NOT NULL CHECK(length(phone)=12 AND phone GLOB '254[17]????????' AND phone NOT GLOB '*[^0-9]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  status TEXT NOT NULL DEFAULT 'initiated'
    CHECK(status IN ('initiated','pending','reconciliation_hold','confirmed','failed')),
  merchant_request_id TEXT NOT NULL DEFAULT '',
  checkout_request_id TEXT UNIQUE,
  receipt_number TEXT UNIQUE,
  result_code TEXT NOT NULL DEFAULT '',
  result_description TEXT NOT NULL DEFAULT '',
  callback_summary TEXT NOT NULL DEFAULT '' CHECK(length(callback_summary)<=4000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_advertiser_funding_requests_account
  ON advertiser_funding_requests(advertiser_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_advertiser_funding_requests_reconcile
  ON advertiser_funding_requests(status,updated_at ASC);

CREATE TRIGGER IF NOT EXISTS advertiser_funding_request_requires_verified_account
  BEFORE INSERT ON advertiser_funding_requests
  WHEN NOT EXISTS(
    SELECT 1 FROM advertiser_accounts a
    WHERE a.id=NEW.advertiser_id AND a.status='active' AND a.currency='KES'
  )
  BEGIN SELECT RAISE(ABORT,'advertiser funding requires an active verified KES account'); END;

CREATE TRIGGER IF NOT EXISTS advertiser_funding_request_currency_locked
  BEFORE UPDATE OF advertiser_id,provider,amount_minor,currency,phone,idempotency_key
  ON advertiser_funding_requests
  BEGIN SELECT RAISE(ABORT,'advertiser funding request terms are immutable'); END;

CREATE TRIGGER IF NOT EXISTS advertiser_funding_request_state_guard
  BEFORE UPDATE OF status ON advertiser_funding_requests
  WHEN NOT (
    (OLD.status='initiated' AND NEW.status IN ('pending','failed','reconciliation_hold')) OR
    (OLD.status='pending' AND NEW.status IN ('confirmed','failed','reconciliation_hold')) OR
    (OLD.status='reconciliation_hold' AND NEW.status IN ('confirmed','failed'))
  )
  BEGIN SELECT RAISE(ABORT,'invalid advertiser funding request state transition'); END;

CREATE TRIGGER IF NOT EXISTS advertiser_funding_request_confirmed_immutable
  BEFORE UPDATE ON advertiser_funding_requests
  WHEN OLD.status='confirmed'
  BEGIN SELECT RAISE(ABORT,'confirmed advertiser funding requests are immutable'); END;

CREATE TRIGGER IF NOT EXISTS advertiser_funding_request_no_delete
  BEFORE DELETE ON advertiser_funding_requests
  BEGIN SELECT RAISE(ABORT,'advertiser funding request history is retained'); END;
