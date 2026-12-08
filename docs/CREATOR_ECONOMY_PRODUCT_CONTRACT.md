# Testagram Creator Economy — Product and Engineering Contract

**Status:** design contract; not a claim that subscriptions, tips or creator payouts are live.

## Product principle

Testagram should make it possible for creators and communities to earn from genuine value without tying creator income to a single platform's changing revenue-share formula or optimizing the product for compulsive engagement.

The creator economy is a set of independent, interoperable revenue products:

1. **Subscriptions:** recurring membership tiers with clear benefits and renewal/cancellation terms.
2. **Tips:** voluntary one-time support, with no promise of reach or preferential ranking.
3. **Paid content and experiences:** member-only posts, collections, Q&A sessions, workshops and community access.
4. **Business tools:** creator/business profiles, audience insights, product/service listings, campaign tools and contact options.
5. **Payouts:** a transparent balance, statement, payout request, reconciliation and dispute history.

A creator must be able to use one product without being forced into the others.

## Existing architecture boundary

The production site remains owned by `Trendyzima/blogger-and-GitHub-`. The current production application uses Blogger as its canonical public publishing/media store, GitHub Pages for frontend delivery, and Cloudflare Workers plus D1 for social APIs and interaction metadata. Preserve the existing OAuth/session system, encryption root, Worker routing, Blogger media path and current production domain configuration.

The separate native Go/PostgreSQL Backend and Data Centre repositories describe a different runtime architecture. Do not silently route this production application to them or copy their schema into D1. Any future migration must be a separately reviewed, end-to-end cutover with an explicit source-of-truth decision.

The current `/api/creator/analytics` endpoint reports engagement metrics only. The existing M-Pesa STK flow is for marketplace orders. Neither is evidence that creator subscriptions, tips, creator balances or creator payouts are implemented.

## Revenue products and access rules

### Subscriptions

- Creators can publish one or more clearly named tiers, prices, billing periods, benefits, eligibility and cancellation terms.
- Prices are stored as integer minor units plus ISO currency; never use floating-point money.
- A membership entitlement is granted only after provider-confirmed payment and successful ledger posting.
- Renewal, cancellation, grace period, failed renewal, refund, chargeback and expiry are explicit states.
- Users can see the next renewal date, current tier, payment history and a straightforward cancellation action.
- Creators cannot subscribe to their own tiers; duplicate active memberships are prevented by database constraints and idempotency keys.
- A creator can pause new subscriptions without silently cancelling existing paid periods.

### Paid content

- Public Blogger posts remain public. A public Blogger URL must never be represented as paywalled.
- Exclusive content must be served through an authenticated, authorization-checked Testagram endpoint. The endpoint verifies a current entitlement on every read and does not expose an unrestricted canonical public URL.
- Initial paid-content formats should be text, structured Q&A and references stored in the existing approved application data path. Any media extension must preserve the documented Blogger-first media policy and prove that the source URL cannot bypass entitlement checks.
- Preview text and metadata may be public; full content, attachments and download endpoints must enforce entitlement.
- Expired, refunded or revoked memberships lose access immediately or at the explicitly disclosed paid-through date, according to the selected plan policy.

### Tips

- Tips are voluntary, one-time payments with a clear recipient, currency, amount and optional message.
- Tips do not buy likes, followers, search placement, recommendation boosts or moderation exceptions.
- The payer receives a durable receipt and can see the provider reference and final state.
- Creator-facing totals distinguish initiated, pending, confirmed, refunded and disputed amounts.

### Business tools

- Business/creator profiles can display contact links, offers and product/service listings with clear sponsored labels where applicable.
- Paid promotion is kept separate from organic ranking and labeled in-feed.
- Campaign reporting distinguishes delivery, clicks and conversions; do not fabricate impressions or attribute a conversion without evidence.
- Community owners can optionally enable paid memberships, but governance, moderation and member safety rules remain in force for paying and non-paying members.

## Money movement and ledger

Use an append-only, double-entry ledger. Provider callbacks are evidence to reconcile against a server-created payment intent; they are not themselves the ledger.

Each transaction must preserve:
- unique internal transaction ID and idempotency key;
- payer, creator/payee and product reference;
- currency, gross amount, provider fee, platform fee, tax/withholding fields when applicable, reserve/adjustment and creator net;
- provider, provider request IDs, receipt/reference, reconciliation status and timestamps;
- immutable journal entries and links to refunds, disputes and payout batches.

Ledger entries are append-only. Corrections use reversing/adjustment entries with an audit reason; never rewrite a posted amount. Balances are derived from posted ledger entries, not mutable client-supplied totals.

The creator dashboard must show gross receipts, each fee/deduction, net earnings, pending/available/reserved balance, payout history and the reason for every hold or adjustment. Label estimates separately from confirmed funds.

## Kenya-first payments and payouts

- Reuse the existing Daraja integration only through a separately reviewed creator-payment flow; do not reuse marketplace order IDs or mutate marketplace payment rows to represent creator income.
- M-Pesa STK initiation creates a server-side intent before contacting the provider. Validate Kenyan phone numbers, amount limits, ownership and rate limits.
- Callback handling must authenticate the callback route, validate the expected checkout ID, amount, payer phone and receipt, then query Safaricom before posting a payment as confirmed.
- Duplicate, delayed, out-of-order and mismatched callbacks must be idempotent and remain pending/held for reconciliation rather than being treated as success.
- Customer collection and creator disbursement are different capabilities. Do not call a creator balance “paid out” because an STK collection succeeded. Enable payouts only after a supported disbursement rail, recipient verification, provider reconciliation and operational ownership are configured and tested.
- Keep payout states explicit: requested, under review, approved, submitted, provider-pending, paid, failed, returned and cancelled.
- Never expose provider credentials, callback tokens, raw sensitive payloads or signed payment details to the browser or logs.

## Fairness and healthy engagement

- Do not pay creators per raw like, refresh, autoplay, notification open or time-on-screen.
- Do not rank posts higher because a creator pays for a subscription or receives tips.
- Do not use artificial scarcity, hidden renewal terms, dark-pattern cancellation, fake earnings counters or misleading payout estimates.
- Give creators clear analytics about meaningful audience activity and content performance while protecting viewer privacy.
- Give users controls over recommendations, chronological feeds, topics, muted accounts and notification frequency.
- Make creator earnings independent of a single ad-revenue or engagement-share formula. The platform may support multiple revenue products with separately disclosed fee schedules.

## Trust, safety and compliance gates

Before accepting real creator money:
- establish the legal entity and payment-provider account that owns the funds flow;
- verify provider approval for the intended collection and disbursement products;
- complete creator/payee identity and business verification appropriate to the product and jurisdiction;
- publish fee, refund, cancellation, payout, tax and dispute policies;
- obtain qualified review of Kenyan payments, consumer, tax and data-protection obligations;
- add fraud monitoring, velocity limits, account takeover controls, sanctions/recipient checks where required, and a human dispute workflow;
- protect payout destination changes with fresh authentication and notifications;
- test reconciliation, reversals, duplicate callbacks, provider downtime and recovery using sandbox accounts before production.

A successful sandbox test is not production approval. If a required provider or compliance gate is absent, the feature must remain disabled and say why.

## Delivery slices and acceptance

### Slice 1 — Creator studio foundation
- Add a dedicated Creator Studio route with engagement analytics, draft/publishing tools, plan setup guidance and an explicit monetization availability state.
- Do not show earnings or payout figures until backed by ledger records.
- Add tests for private analytics access, empty/loading/error states and responsive layout.

### Slice 2 — Subscription catalogue and entitlements
- Add creator plan CRUD, public plan discovery, checkout intents, membership lifecycle and entitlement-checked content reads.
- Test cross-account access, self-subscription prevention, expiry, cancellation, refunds and replayed events.
- Prove public Blogger URLs cannot bypass paywall rules.

### Slice 3 — Tips and accounting
- Add one-time tip intents and provider reconciliation, then immutable ledger postings.
- Test amount/phone mismatch, duplicate callbacks, provider query failure, refund and dispute adjustments.
- Reconcile provider statements against internal ledger totals.

### Slice 4 — Payout operations
- Integrate a provider-approved disbursement capability, recipient verification, payout approvals, idempotent batches, status polling/callbacks and failure returns.
- Test duplicate payout submissions, wrong destination, provider timeout, partial batch failure and recovery.
- Do not enable production payouts without signed-off provider and compliance evidence.

### Slice 5 — Business and community economy
- Add business profiles, labeled paid promotions and optional paid community memberships.
- Keep moderation, reporting, appeals and privacy protections identical for paying and non-paying members.

A slice is complete only when its real UI, Worker authorization, durable data, migrations, automated tests, provider evidence where applicable and production smoke checks all pass. A design, schema, checkout prompt or payment callback alone is not a completed creator-economy feature.
