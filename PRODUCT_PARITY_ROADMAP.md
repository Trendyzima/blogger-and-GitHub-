# Testagram Product Parity & Engineering Roadmap

## Product direction

Testagram is an original, unified public-conversation, knowledge, creator and commerce platform. It should combine proven interaction patterns from X, Quora and Bluesky without copying their names, logos, proprietary code, or exact visual identity.

The product must remain Testagram-owned and preserve the authoritative production source repository: `Trendyzima/blogger-and-GitHub-`.

## Architecture invariants

- Blogger remains the canonical publisher and store for public long-form posts, HTML, labels, media and public post URLs in the current production architecture.
- Cloudflare D1 owns Testagram social relationships, reactions, replies, Q&A, communities, messaging metadata, notifications, moderation records and marketplace records.
- Cloudflare Workers enforce authentication, authorization, validation, rate limits and server-side operations.
- GitHub Pages is the frontend delivery surface; it is not a second content database.
- Cloudflare R2 must not be introduced into the existing media path without a separately reviewed migration. The current media path is Blogger-hosted binaries plus a bounded Worker delivery gateway with byte-range video streaming and explicit `no-store` responses. Media bytes must not persist in Cache API, R2, D1, KV or Durable Objects; public feed metadata may be cached separately.
- Preserve Google OAuth, the existing encryption root, D1 records, M-Pesa fail-closed behavior, DNS, email, and Worker routes.
- Do not introduce Supabase or Xclone as project components.
- Keep mobile web responsive and installable; native Android push is a separate integration and must not be represented as active until proven.

## Product capability map

### 1. Public conversation (X-inspired)

- Home timelines: For You, Following, Latest and media-focused.
- User-owned custom feeds with public/private visibility, descriptions, topic/keyword rules, ranking modes, follow/unfollow, pinning and sharing.
- Posts, threaded replies, quote posts, reposts, reactions, bookmarks, polls, hashtags and mentions.
- Long-form articles with rich text, images, video embeds, drafts, editing, scheduling and canonical share URLs.
- Trends with time windows, location/topic context, anti-spam controls and drill-down conversations.
- Lists of accounts with private/public visibility and dedicated timelines.
- Advanced search across people, posts, articles, answers, communities, pages, media and commerce.
- Live audio rooms, scheduled rooms, speaker/listener roles, moderation controls, recording consent and replay/clip support.
- Live video and richer video publishing where the chosen streaming provider and operating budget support it.
- Creator subscriptions, exclusive posts, tips, analytics and transparent payout accounting.

### 2. Knowledge and expertise (Quora-inspired)

- Question creation, topic tagging, duplicate suggestions and question following.
- Rich answers with images, references, edits, revisions and attribution.
- Answer voting, accepted answers, answer sorting and helpfulness signals.
- Topic pages with expert profiles, top questions, unanswered questions and topic followers.
- Knowledge Spaces with owners, editors, contributors, moderation rules, curated sections and shared collections.
- Expert discovery based on topic contributions and quality signals, not merely follower counts.
- Digest preferences: daily/weekly delivery, followed topics, unanswered questions, top answers, saved items and creator/community updates.
- Digest delivery through an opt-in email channel and an in-app digest archive; unsubscribe and frequency controls are mandatory.

### 3. User-controlled discovery and moderation (Bluesky-inspired)

- Custom algorithmic feed directory with descriptions, previews, creator attribution and install/uninstall controls.
- Starter packs containing recommended accounts and feeds, with shareable URLs and QR-friendly landing pages.
- Pinned feeds and reorderable timeline navigation.
- Mute words, mute accounts, block accounts, quote/reply controls and granular content warnings.
- Moderation labels that can be applied to accounts and individual posts; users choose hide, warn or show preferences.
- Public moderation decisions and appeal workflows with moderator audit trails.
- An open integration/federation boundary that does not compromise Testagram's canonical account and profile records.

### 4. Identity, profiles and relationships

- Stable Testagram identity and unique handles; profile photo, cover, bio, location, links and verification status.
- Follow, unfollow, follow requests, private accounts, follower/following lists and mutual connections.
- Profile tabs for posts, replies, articles, media, likes, reposts and curated content, respecting privacy controls.
- Account export, deactivation, deletion workflows, session/device management and privacy settings.
- Optional domain verification and interoperable identity only after abuse and account-recovery controls are in place.

### 5. Messaging and notifications

- Direct messages, group conversations, attachments, voice notes, reactions, reply-to-message, search, read receipts and typing state.
- Device-to-device end-to-end encryption requires a reviewed protocol, key lifecycle, multi-device recovery and safety-number verification; server-side AES-GCM encryption at rest is not E2EE.
- In-app notifications with grouping, preferences, deep links, unread state and reliable pagination.
- Background Web Push with VAPID signing, encrypted payloads, delivery queue, retries, expiry, dead-letter records and delivery metrics.
- Native Android push through Firebase Cloud Messaging only after the Android client and credentials are configured and verified.
- Email digests and critical account/security notices with explicit preferences and unsubscribe rules.

### 6. Creator, media and commerce

- Creator studio for quick posts, articles, video, drafts, scheduling, revision history and cross-posting to connected Blogger blogs.
- Blogger-first media pipeline: originals and supported image/video uploads remain in Blogger; D1 stores secondary references and metadata (owner, blog, Blogger URL, MIME type, size, dimensions, duration, alt text/caption and post association); Workers validate registrations and edge-cache Blogger-hosted media. Do not persist duplicate originals in R2 or another object store. Any future media transformations must preserve Blogger as the canonical original and be reviewed against Blogger's actual capabilities.
- Human review and automated media classification for safety; text-only screening is not a visual moderation system.
- Marketplace seller onboarding, seller verification, product editing, stock, carts, orders, delivery tracking, refunds and audit trails.
- M-Pesa STK Push with callback authentication, amount/phone/receipt reconciliation and provider-side confirmation before marking paid.
- Creator monetization and marketplace payouts must use auditable ledgers, idempotency and provider reconciliation; never invent payment success.

### 7. Safety, integrity and platform operations

- Rate limits, spam/abuse detection, anti-scraping controls, account takeover defenses and suspicious-login signals.
- Report flows for posts, profiles, answers, messages, communities, media and commerce.
- Moderator queues, evidence, notes, action history, appeals and scoped moderator roles.
- Search and recommendation exclusions for blocked, suspended, private or otherwise restricted content.
- Accessibility: keyboard navigation, screen-reader labels, contrast, captions, reduced motion and alt text.
- Observability: structured logs, request IDs, health checks, latency/error metrics, queue depth, delivery outcomes and deployment rollback guidance.
- Data retention, privacy policy, consent and age-appropriate safety controls.

## Creator economy contract

The detailed product, ledger, payment-security, Kenya-first M-Pesa, payout, fairness and release-acceptance contract is maintained in [`docs/CREATOR_ECONOMY_PRODUCT_CONTRACT.md`](docs/CREATOR_ECONOMY_PRODUCT_CONTRACT.md). Treat subscriptions, tips, paid content and creator payouts as separate deliverables. The current creator analytics endpoint is engagement-only, and marketplace M-Pesa payments are not creator payouts. Do not advertise monetization as live until its end-to-end acceptance gates pass.

## Delivery sequence

Work follows Build → Integrate → Run → Fix → Verify. Ship coherent vertical slices, not disconnected mock screens.

### Phase A — Audit and harden the existing product

1. Inventory every frontend route, Worker endpoint, D1 table, workflow, secret and external integration.
2. Verify each feature against live authenticated and unauthenticated flows.
3. Fix authorization gaps, cross-account access, pagination, validation, rate limits, error handling and mobile layout.
4. Add regression tests for the most sensitive flows: OAuth/session, private profiles/follows, messages, notifications, moderation, orders and payments.
5. Keep the production domain and existing backend stable while changes ship.

### Phase B — Social discovery

1. Build custom-feed definitions, subscriptions, pinned feeds and ranking modes.
2. Add lists and starter packs.
3. Improve trend aggregation and advanced search.
4. Add feed transparency controls: why a post appears, hide topic/account, reset recommendations and Following-only mode.

### Phase C — Knowledge network

1. Upgrade Q&A answer editor, revisions, citations and sorting.
2. Build topic expert pages and collaborative Spaces.
3. Implement scheduled personalized digests with preference management and delivery logs.

### Phase D — Reliable communication

1. Finish Web Push signing and delivery queue/retry/dead-letter handling.
2. Add group messaging, attachments and voice notes.
3. Design and implement reviewed E2EE and device key management.
4. Integrate native Android FCM when the Android application is ready.

### Phase E — Media and creator economy

1. Improve the Blogger-native upload and media-registration workflow, including secure URL validation, image/video metadata, alt text, captions, post association and edge-cache behavior. Do not introduce a competing binary store.
2. Add captions, accessibility, moderation and reliable playback.
3. Finish creator subscriptions and ledger-backed payouts.
4. Complete M-Pesa, seller operations, delivery and refund provider reconciliation.

### Phase F — Open ecosystem and scale

1. Define stable public APIs and developer documentation.
2. Implement federation adapters behind a clear identity boundary.
3. Add scalable search/indexing, caching, queues and abuse controls.
4. Run load, recovery, backup/restore and security testing.

## Acceptance standard

A capability is complete only when:
- The user can discover and operate it through the real interface.
- The authenticated Worker/API enforces permissions and validates inputs.
- Data persists server-side and is scoped correctly.
- Empty, loading, error, retry and mobile states work.
- Automated checks cover the important paths.
- Production deployment and a live smoke test pass where risk warrants it.
- External providers are configured and verified before the feature is described as operational.

Never label a registration endpoint as delivery, a stored refund request as a completed refund, server-side encryption as E2EE, or a UI mock as a working feature.
