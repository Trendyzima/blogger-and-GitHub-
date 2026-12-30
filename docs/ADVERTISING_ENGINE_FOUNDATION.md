# Blueski advertising engine and accounting foundation

## Scope

This foundation is additive and starts closed. It defines the advertiser, campaign, creative, placement, delivery-measurement, billing-statement and source-aware accounting records required before ad delivery can be enabled.

It does not activate advertising, collect advertiser funds, create payable creator earnings, or issue withdrawals.

## Delivery and eligibility boundaries

- Advertiser accounts default to pending review. A delivery placement can become active only when the advertiser is active and both the campaign and creative are approved.
- Campaigns and creatives are reviewable records; placement activation is rejected when any required approval is missing.
- Delivery events require server-verified signature metadata, a unique event-key hash and a unique nonce hash. Raw viewer identity and client-reported prices or earnings are not stored.
- Qualification decisions are append-only. A client event is not automatically a billable impression or creator earning.
- Creator-attributed delivery requires a matching creator-owned catalogue item, verified rights and policy review, an eligible creator-program record with age/identity/payee verification, and explicit ads opt-in.
- Advertiser funding is an immutable event log. A confirmed-funds event requires an active advertiser and a non-empty reconciliation reference. Funding is not a balance until the matching source-aware journal is posted.
- Budget availability, pacing, fraud scoring, viewability thresholds and campaign selection remain server-side runtime responsibilities; they must not trust client-provided earnings or mutable counters.

## Accounting model

The legacy supporter-payment journal remains unchanged. Its transaction foreign key continues to identify actual supporter transactions; advertising must never fabricate a supporter transaction to reuse that ledger.

The new source-aware economic journal uses integer minor units and explicit source types such as advertiser funding, ad-delivery settlement, advertiser refund, creator payout and payout return. Every journal starts as a draft. A database posting guard rejects posting unless at least two currency-matched lines exist and total debits equal total credits. Posted journals and their lines are immutable. Source identity and idempotency keys are unique.

This supports traceable double-entry postings without treating an estimate, impression event, pending funding callback or statement as cash.

## Next runtime gates

Before enabling any placement:
1. Verify provider funding callbacks against the provider's authenticated signature and reconcile provider reference, amount, currency and advertiser.
2. Post the confirmed funding event idempotently to the economic ledger.
3. Compute available advertiser funds from posted ledger balances and reserve campaign budgets transactionally.
4. Issue short-lived server-signed delivery tokens and enforce nonce/replay protection.
5. Independently qualify viewability, clicks and invalid traffic; hold suspicious events.
6. Produce advertiser and creator statements from the same qualified event set and reconcile their totals.
7. Post creator/platform/provider/tax/reserve splits as balanced journals only after advertiser funds and statement reconciliation are verified.
8. Keep withdrawals disabled until payout-provider identity, callback, reversal and reconciliation tests pass.

## Data safety

The migration creates empty tables only. It does not enroll existing members, alter Blogger ownership, modify existing account records, or run against production D1. The first creator-attributed delivery must be an explicit, verified opt-in for an eligible creator and eligible content.
