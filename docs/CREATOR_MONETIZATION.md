# Testagram Creator Economy — implementation and launch gates

## Current implementation

- Creators can publish and pause public supporter offers priced in KES (KES 20 minimum, whole-shilling prices).
- Offers support one-time, monthly and yearly payment intervals. Monthly/yearly offers are **manual renewals**, not automatic recurring billing.
- Creator Studio combines the existing post composer/publishing workflow with audience and engagement analytics. Revenue is shown only from balanced ledger journals; pending payment requests are displayed separately.
- Offer prices and transaction components are stored as integer KES minor units with an explicit ISO currency.
- Checkout requires a client idempotency key; duplicate keys return the existing payment intent instead of issuing another STK prompt.
- A transaction is counted as paid only after Safaricom callback metadata matches the expected amount and phone number, the STK Push Query confirms success, and an idempotent balanced double-entry journal is posted.
- Monthly and yearly membership records are created only after that balanced journal is confirmed; one-time support does not create a membership. Membership records currently show the access period but do not yet gate paid posts or videos.
- The platform fee is disclosed as 5% before payment activation; provider fees and applicable taxes may also apply.
- The ledger records the creator's net payable liability. It does not claim that this amount has been withdrawn or settled to a creator. Pending STK intents are displayed separately and are never included in confirmed earnings. Journal headers, amount components and journal lines are append-only.

## Mandatory launch gates

Creator checkout is deliberately disabled unless `CREATOR_PAYMENTS_ENABLED=true` **and** the existing Daraja credentials are present. Do not enable this flag just because marketplace STK checkout works.

Before activation, Testagram must establish and document:

1. The appropriate licensed payment-service-provider / marketplace arrangement and Safaricom approval for the intended creator-funds flow.
2. Safeguarding, segregation, reconciliation, chargeback/refund, complaints and unclaimed-funds procedures suitable for the selected arrangement.
3. A verified creator payout rail (including identity/KYC, beneficiary validation, payout reconciliation and failed-payout handling).
4. Terms covering creator eligibility, prohibited content, refunds, taxes, fees, cancellations and disputes.
5. End-to-end sandbox and low-value production verification with real authorized accounts, including duplicate callbacks, callback loss, mismatch and refund cases.

The Central Bank of Kenya describes payment service providers broadly to include entities that receive, store or process payments, and the National Payment System Regulations include authorization and safeguarding requirements. Obtain Kenyan legal/compliance review and use an appropriately authorized partner before handling creator funds. See the CBK National Payments System information and Kenya Law's current National Payment System Regulations.

## Not yet implemented

- Automatic subscription renewal and paid-content entitlement enforcement.
- Creator cash-out / B2C payouts.
- Paid post/video access controls.
- Refund execution and dispute workflows for creator payments.
- Tax documents and creator tax reporting.

Creator offer benefits are descriptive only until paid-content entitlement checks are built. Monthly and yearly offers require manual supporter approval for each payment.


Do not market any of these as available until they are built, tested and operational.
