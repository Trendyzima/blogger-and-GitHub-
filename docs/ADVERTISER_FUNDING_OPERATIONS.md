# Advertiser M-Pesa funding — controlled activation

This is an isolated advertiser-funding path. It does not reuse or mutate creator supporter-payment transactions, callbacks or the legacy creator journal.

## Required Worker configuration

Keep ADVERTISER_FUNDING_ENABLED unset or false until all prerequisites are reviewed and tested. To enable sandbox testing, configure:

- ADVERTISER_FUNDING_ENABLED=true
- Existing Safaricom credentials: MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY, and MPESA_ENV
- ADVERTISER_MPESA_CALLBACK_TOKEN as a new, high-entropy secret
- ADVERTISER_MPESA_CALLBACK_URL as the matching HTTPS callback URL, for example https://api.blueski.top/api/advertising/funding/callback?token=dedicated-token

Do not reuse MPESA_CALLBACK_TOKEN or MPESA_CALLBACK_URL; those remain dedicated to the existing supporter/market payment flows. Never commit secrets to Git.

## Flow and accounting

1. An authenticated owner of an active, verified KES advertiser creates an idempotent funding request.
2. The Worker persists the immutable request terms and funding_intent event before requesting an STK push.
3. A dedicated callback token authenticates Safaricom callbacks. Callback amount, phone and receipt must match the persisted request.
4. The Worker queries Safaricom STK status. A callback alone never credits funds.
5. Only a provider-confirmed result creates an immutable funds_confirmed event.
6. The Worker posts a balanced economic journal: debit M-Pesa payment clearing and credit the advertiser's funds liability. It verifies the posted journal balance before marking the request confirmed.
7. Replays are idempotent. Ambiguous provider/network responses enter reconciliation_hold; the system does not automatically issue a second STK push.

## Not activated by this implementation

- Campaign budget reservation or spend authorization
- Ad placement activation or ad delivery
- Advertiser billing, creator settlement or creator earnings
- Refunds, reversals, withdrawals or M-Pesa B2C payouts

Campaign approval now requires the separate budget-reservation migration and atomically reserves the campaign's full approved budget from posted, unreserved advertiser funds. Pausing or ending a campaign releases the reservation; resuming must pass the available-funds check again. Reservations are commitments only and do not authorize delivery or record spend. The funding and budget D1 migrations are additive and must be provisioned separately after schema review. No production D1 migration was run for these changes. Do not enable advertiser funding in production until the merchant settlement account, payment-provider permissions, callback configuration, compliance obligations, reconciliation operations and sandbox tests have been reviewed.

## Signed delivery and measurement — controlled activation

The Worker also supports a separate signed delivery path, gated by AD_DELIVERY_ENABLED. Keep this flag unset or false until the signing keys and review controls are configured.

Required secrets/configuration:
- AD_DELIVERY_HMAC_KEYS: JSON object mapping key IDs to high-entropy secrets (each at least 32 characters)
- AD_DELIVERY_ACTIVE_KEY_ID: key ID used for new tokens
- AD_DELIVERY_ENABLED=true only after review and sandbox validation

Placements are created paused. Activation requires the delivery flag, signing keys, an active verified advertiser, approved campaign and creative, a campaign inside its scheduled window, and a reserved budget. Releasing a campaign budget or changing campaign, creative or advertiser eligibility automatically pauses active placements.

The server issues short-lived HMAC-signed, viewer-bound, one-use event tokens. Event ingestion checks signature, expiry, placement/asset state, viewability thresholds, replay uniqueness, self-traffic and per-viewer frequency. Views require a prior qualified impression; clicks are recorded through a signed server-side redirect and also require a prior qualified impression. Client-reported viewability values are still telemetry and are not cryptographic proof of human attention; these decisions must not be treated as final billable spend or creator earnings without the later independent fraud-review and settlement layers.

The signed delivery token may now carry an optional creator content context. Main resolves the creator from the canonical monetization catalogue and accepts the context only when the content is still public, creator-owned, rights-attested, policy-reviewed, opted in, and the creator programme identity/age/payee checks are eligible. The signed creator/content identity is revalidated before each event and is written from the server-verified token into the immutable delivery event; clients cannot submit a creator ID. This is an attribution candidate, not a payable earning: the current layer still lacks independent invalid-traffic review, advertiser spend finalization, versioned creator-share calculation, advertiser/creator statement reconciliation and balanced creator revenue settlement. Client viewability telemetry is not proof of human attention. No ad event is billable and no creator earning is created by this layer. This work did not set or change any delivery flag or signing key, did not activate any placement, and did not run a production migration.

## Campaign pricing and advertiser billing preview

Every campaign must have an advertiser-selected positive unit rate in currency minor units before it can enter moderation or be approved. Pricing is immutable after submission; draft or rejected campaigns can update their rate. The billing model defines the unit: CPM is per 1,000 qualified impressions, CPV is per qualified view, and CPC is per qualified click.

The owner-scoped `GET /api/advertising/campaigns/:id/billing-preview?from=<ISO>&to=<ISO>` endpoint calculates a period estimate from qualified delivery decisions. It is limited to past periods of at most 31 days and reports the event counts, selected rate and estimated gross amount.

This is strictly a preview: it creates no advertiser billing statement, debits no advertiser funds, posts no journal, and credits no creator wallet. Qualified client-viewability telemetry still requires independent fraud review before it can become final billable spend. Creator revenue allocation additionally requires trusted feed-context attribution and an approved revenue-share policy; neither is inferred from an advertiser's rate.
