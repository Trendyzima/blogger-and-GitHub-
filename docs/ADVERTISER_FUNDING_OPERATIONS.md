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
