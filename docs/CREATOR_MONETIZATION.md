# Blueski Creator Economy — implementation and launch gates

## Existing capabilities verified in Main source

The production Main repository currently contains:
- Creator Studio with audience/engagement analytics, creator offer creation, offer pause/archive, member-only content composition and a creator transaction ledger view.
- KES supporter offers with one-time, monthly and yearly billing labels. Monthly/yearly payments are manual renewals; automatic recurring billing is not implemented.
- A separate creator checkout path using M-Pesa STK, an idempotency key and a server-created payment intent.
- Callback metadata validation followed by an STK Push Query before a confirmed payment is journaled.
- Append-only, double-entry creator journal records. A creator payable is a platform liability, not proof that a creator has received cash.
- Membership records created after payment reconciliation and a Worker endpoint that checks for a current, matching membership before returning full exclusive-content bodies. Public preview metadata is separate from the full body.

## Still disabled or incomplete

- Creator checkout remains disabled unless `CREATOR_PAYMENTS_ENABLED=true` and the required Daraja configuration is present. Do not enable it merely because marketplace checkout is operational.
- Creator withdrawals/payouts are explicitly disabled. The current dashboard returns `payoutsEnabled=false`.
- Monthly and yearly offers do not automatically renew.
- The current exclusive-content endpoint gates text bodies, but paid media/video delivery, signed media access and Blogger URL bypass resistance need separate verification before the feature can be advertised as a complete paywall.
- No creator ad-revenue-share pipeline currently turns valid, viewable ad impressions and advertiser settlement statements into ledger-posted creator earnings.
- No separate gifts/live-gifts product, brand campaign marketplace, or affiliate attribution and settlement system is verified.
- Refund, chargeback, dispute, tax reporting and creator payout operations are not complete.
- Engagement views and video plays are not payable ad impressions. No creator earnings may be estimated from raw views.

## Expansion foundation

Migration `20261230_creator_economy_foundation.sql` adds additive, initially empty structures for:
- creator program eligibility and append-only review history;
- per-creator monetization product preferences, all disabled by default;
- deduplicated public-content ad-impression event candidates and append-only qualification decisions;
- immutable, versioned ad-revenue period statements with integer-minor-unit allocation and explicit reconciliation state.

These tables do not enroll existing members, create money, activate advertising, or enable payouts. A trusted server-side ad event verifier and ad-serving integration must create and qualify impression events. Period statements must be reconciled to advertiser/provider funds and posted through the existing balanced creator ledger before any amount can be called payable.

## Target monetization products

1. **Ads revenue share:** eligible public posts and Shorts/Reels, with viewability, valid-traffic, frequency, geography and content-suitability checks; deduplicated event attribution; transparent policy version; reconciled advertiser receipts; immutable creator statements.
2. **Tips and gifts:** voluntary one-time support, including live gifts only after live-session integrity, abuse controls and payment confirmation are ready.
3. **Memberships:** clear benefits, pricing, renewal terms, cancellation, failed-payment and expiry states. Do not describe manual renewal as recurring subscription billing.
4. **Paid content and experiences:** server-side entitlement checks on every read and media delivery; no public Blogger URL may bypass paid access.
5. **Brand partnerships:** creator discovery, campaign briefs, contracts, deliverables, approval, disclosure, budget controls and evidence-backed reporting.
6. **Affiliate commerce:** explicit disclosures, click/conversion attribution, returns and refund reconciliation.
7. **Creator financial center:** gross receipts, provider/platform fees, taxes/withholding, reserves, creator net, pending, available, paid, statements, adjustments and dispute history.
8. **Payout operations:** verified beneficiary, approved Kenyan disbursement partner, idempotent payout batches, dual control, provider acknowledgments, status reconciliation and returned-payment recovery.

## Non-negotiable money and trust controls

- Use integer minor units and ISO currency; never floating-point money.
- Keep payment collection and creator disbursement separate.
- Never accept a client-provided creator, impression count, CPM, revenue amount, fee or payout status as authoritative.
- Do not pay for raw likes, autoplay, refreshes, notification opens or time-on-screen.
- Organic ranking and moderation must not be bought by advertisers, creators or supporters.
- Store and disclose the applicable policy version and fee schedule; do not invent a revenue split or CPM guarantee.
- Use append-only journals and statement snapshots; corrections use reversal/adjustment records.
- Keep fraud holds, refunds, disputes and provider mismatches out of available creator funds.
- Production activation requires legal and tax review, an approved payment partner, safeguarded-funds arrangements, creator/payee verification, published terms, dispute handling and verified payout reconciliation.

## Architecture boundaries

Main remains the authoritative production runtime with Worker/D1 for social and monetization metadata. Blogger remains each member's own canonical public publishing/media store. Preserve existing account data and ownership; no account migration or data transfer. Do not introduce Supabase, TinyFish, Redis or Vercel. Do not alter production secrets or activate payment/payout flags without explicit authorization and completed operational gates.

A feature is complete only after its UI, Worker authorization, durable schema, tests, provider evidence where applicable, reconciliation and production-safe smoke checks pass.
