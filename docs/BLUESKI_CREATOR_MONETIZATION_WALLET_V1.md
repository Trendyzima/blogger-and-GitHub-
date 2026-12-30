# Blueski Creator Monetization and Profile Wallet — V1

**Status:** implementation contract, not a claim that advertising, creator ad-revenue settlement or cash-out is live.

## Product outcome

Every eligible Blueski article and video is enrolled by default once the creator accepts the applicable terms and the account/content passes ownership, rights and policy checks. Creators can pause monetization globally or exclude an item. "All articles and videos" means every eligible item is discoverable by the monetization engine; it does not mean every view must contain an ad. Frequency caps, inventory, consent, user controls, geography, rights, privacy and brand-safety can suppress a placement.

Revenue products: labeled in-feed/article sponsored placements; video pre-roll/post-roll and carefully limited mid-roll; creator ad-revenue share; tips/gifts; memberships and paid experiences; sponsorships/branded collaborations; disclosed affiliate/product links; creator analytics, statements and payouts.

Never place ads on private, restricted, blocked, deleted, unowned or rights-disputed content. Do not change organic ranking because a creator pays or an advertiser bids.

## Ten-repository authority boundaries

- Main (Trendyzima/blogger-and-GitHub-) is the only production runtime, identity/authorization authority, D1 owner, public API and ledger authority.
- Blogger remains each creator's canonical publishing and media origin. Each member's own connected Blogger blog remains member-owned; Main verifies post/video ownership and never re-hosts media bytes for monetization.
- API (Trendyzima/testagram-api) owns versioned OpenAPI, JSON schemas, event contracts and SDK compatibility only.
- Flutter consumes Main APIs and presents profile-linked wallet, creator studio, ad controls and payout state. It never calculates or mutates balances locally.
- Actions Rank owns CI and cross-repository contract verification, not production money or ad delivery.
- Algorithm owns deterministic ranking research/evaluation. Ad spend and creator earnings do not buy organic ranking.
- Federation owns ActivityPub protocol primitives. Federated content is monetized only where rights, origin policy, creator attribution and measurement are verifiable; otherwise suppress monetization.
- CDN owns media compatibility fixtures only; Blogger remains media origin.
- Community Notes supplies context/moderation methodology; Main owns enforcement and eligibility.
- Testagram-backend remains an optional bounded metadata-only Blogger video-feed staging worker. It receives no wallet, payment, ad or media-byte authority.
- Data Centre supplies offline privacy, retention, deletion, recovery and resource-boundary conformance only. It is not a runtime or financial ledger.

## Creator wallet attached to profile

Every creator profile's Wallet / Earnings entry point resolves to the same canonical authenticated user ID. Never resolve ownership from username, display name, Blogger URL or client-supplied recipient ID. Public profiles may show only creator-approved public badges or optional aggregate earnings. Balance, transactions, payout destination, tax/KYC data and payment references remain owner-only.

Wallet surfaces show available, pending, reserved and lifetime-paid amounts separately; currency and as-of timestamp; revenue by source; item-level earnings linked to article/video; fees/taxes/refunds/disputes; statements; payout destination status and payout history. Sensitive changes require step-up authentication and notifications. Profile route changes, usernames and content IDs must never enable cross-account wallet reads.

## Content coverage and eligibility

At publication and synchronization, Main creates or refreshes an eligibility record for each verified owned article/video: stable content key, source type, owner ID, Blogger blog/post identity or native post key, rights evidence, policy state, monetization state, currency, timestamps and exclusion reason. Never trust author IDs from clients or public feeds.

Lifecycle: pending_review → eligible → active; or limited, paused, ineligible, removed. Re-evaluate on edit, deletion, Blogger ownership/role change, account suspension, rights report or moderation change. Recheck visibility before ad rendering and billable event recording.

Article placements are clearly labeled sponsored cards in feeds and separate display/native slots around article content. Do not rewrite creator articles or inject deceptive inline ads. Video placements default to pre-roll/post-roll; mid-roll only under versioned duration and UX policy. Shorts/Reels remain naturally interleaved with other feed content and may carry frequency-capped labeled placements. Autoplay starts, refreshes, muted loops and background playback are not automatically billable views.

## Advertiser marketplace and measurement

Campaigns require advertiser identity, review state, objective, audience constraints, geography, creative/destination, budget, bid/price model, pacing, schedule, frequency cap, spend limit and pause/expiry controls. Advertiser spend and creator liabilities are separate.

Track privacy-minimized events: eligible opportunity, auction/winner, served, viewable impression, qualified video view, click, conversion and invalidation. Use signed short-lived tokens, deduplication IDs, server validation, velocity limits, bot/click-fraud signals, replay protection and reconciliation. Do not target on sensitive traits or expose raw viewer identities to creators/advertisers.

Creator share is calculated only from verified non-invalidated events and an explicitly versioned revenue-share schedule. Persist schedule/version and calculation inputs with every earning. Do not invent CPM/RPM or promise fixed rates. Invalid traffic and corrections use append-only reversing journals.

## Money and payout invariants

Use Main's append-only double-entry ledger. Monetary values are integer minor units plus ISO currency; never floating point. Journal posting is balanced, atomic, idempotent and immutable. Balances derive from posted entries, not client state.

Separate advertiser receivable/collected campaign funds, gross creator share, platform revenue, provider fees/tax, pending and reserved creator liabilities, available payable, payout-in-flight and settled payout, refunds/chargebacks and adjustments. An event is not an earning until validated and journaled. An earning is not available until reserve and reconciliation conditions pass. A payout is not paid until provider evidence is reconciled. Every transition has actor, reason, source and timestamp.

Payout states: not_configured, verification_required, eligible, requested, under_review, approved, submitted, provider_pending, paid, failed, returned, cancelled, held. Failed payout returns funds through balanced journal entries exactly once. Payout destination changes require re-authentication, verification and notification.

## Kenya-first provider and compliance gates

Keep KES initially unless a separately reviewed multi-currency design is approved. Do not reuse marketplace order IDs or payment rows to represent creator ad revenue or payouts. STK collections and B2C disbursements are distinct provider capabilities.

Do not enable real creator withdrawals or advertise live ad-revenue sharing until the payment partner confirms the exact creator-funds/disbursement model; safeguarding, settlement, reconciliation, chargeback, complaints and unclaimed-funds operations are approved; creator KYC/beneficiary verification is live; tax and consumer disclosures are reviewed; and sandbox plus authorized low-value production tests pass. Use an appropriately authorized partner and qualified Kenyan payments, tax, consumer and data-protection review. Feature flags remain off until all gates are evidenced. An STK top-up or marketplace checkout does not prove creator payout readiness.

## Creator UX and controls

Creator Studio lets creators view every owned article/video and its status; enable/disable globally or per item; understand and appeal exclusions; see estimated, confirmed and available earnings separately; inspect item-level/source revenue; verify payout destinations; request/track payouts; and download statements/tax summaries. Never show fake counters or estimated funds as withdrawable. Tips do not buy reach, ranking, followers or moderation exceptions.

## Security and privacy

Enforce ownership on every operation, object-level authorization, CSRF for cookie sessions, strict schemas, idempotency keys bound to request hashes, webhook signatures/timestamp windows/replay ledgers, rate limits, append-only audit logs, least-privilege secrets, encrypted payout identifiers and redaction. Never put wallet balances, payout destinations, KYC data, viewer identity or private analytics in public profiles, feeds or federation payloads. Financial retention must follow approved legal retention policy.

## Delivery sequence

1. Forensic audit Main monetization routes, D1 tables/migrations, journal invariants, profile routes, content ownership and flags; reconcile docs against source/tests.
2. Add versioned API/event schemas and cross-repository fixtures.
3. Implement eligibility and creator controls for every owned article/video; test Blogger sync/edit/delete and native video lifecycle.
4. Implement privacy-safe ad inventory, delivery and measurement with invalid-traffic controls; isolate advertiser billing.
5. Implement creator share calculation and balanced ledger postings.
6. Bind existing wallet to canonical profiles and Creator Studio; owner-only private views.
7. Implement verified payout destinations, payout requests, provider integration, reconciliation, recovery and statements.
8. Integrate Flutter and contract tests across profile, wallet, feeds, articles, videos and mobile.
9. Add federation, ranking, moderation, CDN, metadata-worker and Data Centre conformance without expanding their authority.
10. Run unit, migration, authorization, idempotency, webhook, abuse, end-to-end and operational tests. Keep real-money switches disabled until compliance/provider gates pass.

## Acceptance criteria

- Every eligible owned article/video appears in the monetization catalogue; opt-outs/exclusions are respected.
- Private, blocked, deleted, restricted, unowned or rights-disputed content never receives ads or earnings.
- Duplicate view/click/callback cannot double-charge or double-credit.
- Every earning maps to one canonical creator profile and source content reference.
- Wallet totals reconcile to balanced ledger entries; clients cannot mutate balances.
- Creator A cannot access Creator B's wallet, transactions, tax data or payout destination.
- Advertiser spend, platform revenue and creator payable reconcile independently.
- Payouts remain disabled until provider, legal, safeguarding, tax and operational gates are complete.
- Existing accounts and Blogger ownership remain untouched; no migration or legacy account mutation is part of this work.
