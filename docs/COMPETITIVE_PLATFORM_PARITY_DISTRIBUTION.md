# Competitive platform parity: nine-repository implementation allocation

**Status:** forensic allocation and acceptance contract; not a claim that every listed capability is implemented or production-ready.
**Product:** Testagram. **Production authority:** `Trendyzima/blogger-and-GitHub-`.
**Reference surfaces:** X, Quora, Bluesky, Mastodon and Facebook.

## Governing rules

1. Implement Testagram-owned capabilities inspired by public product patterns. Do not copy proprietary code, names, logos, visual identity, private APIs or protected content.
2. Preserve working implementations. Before adding a feature, inspect its current UI, Worker route, D1 schema, API contract, Flutter consumer and tests. Extend an existing path instead of creating a parallel one.
3. A feature is complete only when its UI, authenticated API, persistence, owner/visibility checks, abuse controls, accessibility, migration, regression tests and release evidence agree.
4. Main remains the sole product runtime, identity and authorization authority. The API repository is the contract authority, not a gateway. Actions Rank is CI/evaluation, not a product runtime.
5. Preserve member-owned Blogger publishing. Do not create a central publishing blog, alternate identity authority, second database, second production backend or permanent media origin.
6. ActivityPub and AT Protocol are distinct. ActivityPub support must never be described as Bluesky interoperability. AT Protocol requires a separately designed and tested adapter.
7. The ninth repository is limited to the optional bounded Blogger video-feed metadata worker/migration source. It must not acquire social APIs, user identity, durable social state or video bytes.
8. The supporting `Testagram-data-centre-` repository is outside the canonical nine and is not to be silently substituted for one of them.

## Existing capability evidence to preserve

The current Main source tree and targeted test suites already show substantial foundations:
- X-like timelines, ranked feed explanations, posts, replies, reposts, quote posts, polls, bookmarks, lists/custom feeds, advanced search, saved searches, hashtag/trend discovery and multi-column Social Desk.
- Quora-like questions, answers, voting, accepted/featured answers, answer revisions, topic discovery and community governance/discussions.
- Bluesky-like custom feeds, starter packs, pinned feeds, creator/topic curation and mute preferences.
- Mastodon-like ActivityPub/WebFinger primitives, signed delivery, remote interactions and hashtag serialization.
- Facebook-like Pages, communities/groups, events, Marketplace, video/Reels discovery and creator analytics.

These are implementation foundations, not blanket production acceptance. Existing docs contain stale gap statements; the inventory must be reconciled against source, migrations, API maturity and current tests before code is added.

## Feature allocation across the nine repositories

| Repository | Owns in this programme | Must not own |
|---|---|---|
| `blogger-and-GitHub-` (Main) | All product UI and runtime work: identity, profiles, social graph, posts, replies, polls, Q&A records, communities, Pages, events, search, feeds, moderation, labels, notifications, messaging, creator/commerce workflows, scheduling, analytics, ATProto/ActivityPub execution routes, D1 migrations and production deployment. | A second runtime, identity authority, central Blogger account, or competing media store. |
| `testagram-flutter-client-` | Native Android screens and interaction parity: timelines, composer, Q&A, Pages/groups/events, Marketplace, feed directory, moderation controls, messaging, notifications, accessible media playback, offline-safe state, deep links, device permissions and verified native push. Consume Main APIs only. | Canonical records, ranking authority, Blogger OAuth grants, direct VPS calls or private backend endpoints. |
| `testagram-api` | Versioned OpenAPI/JSON schemas and SDKs for every new/changed Main route; typed feed explanations, search filters, Q&A citations, expertise attestations, feed/label subscriptions, events, messaging, moderation appeals, scheduling, creator analytics, export/migration and protocol adapters. Maintain compatibility and maturity states. | Runtime handlers, direct database access or independent authentication. |
| `actions-rank` | Cross-repository CI, immutable source pins, contract compatibility, migration checks, feature-wiring assertions, privacy/safety invariants, synthetic evaluation, feed-quality benchmarks, abuse/fairness tests and release evidence aggregation. | Product APIs, user-level data, credentials, direct D1 access, production ranking or media ingestion. |
| `federation` | ActivityPub/WebFinger protocol primitives and conformance; Mastodon interoperability edge cases; separately namespaced AT Protocol protocol primitives only after design review (DID/handle resolution, record/lexicon validation, feed-generator declarations, label exchange and portability types). | Main identity, account linking consent, durable product state, production endpoints or treating ActivityPub IDs as AT DIDs. |
| `cdn-` | Blogger-origin compatibility fixtures for images/video, MIME/metadata, range/206, seek/buffer, redirect handling, cache isolation, privacy and token-bearing video.g URL behavior; media accessibility/caption test fixtures. | Media binaries, public CDN runtime, upload service, cache origin or byte proxy. |
| `the-algorithm` | Deterministic ranking research and offline evaluation: feed relevance, freshness, diversity, topic/creator controls, negative feedback, quality/fairness metrics and explainability reason codes. Review AGPL-3.0 obligations before any source reuse. | Production ranking service, user authorization, private history store or direct runtime dependency without license/security review. |
| `communitynotes` | Context-note methodology, contributor diversity, rating/consensus quality, brigading resistance, evidence-quality evaluation, note helpfulness and offline fairness/safety tests. Review Apache-2.0 and third-party artifact/data terms before reuse. | Product note records, contributor identity, moderation decisions, appeals, D1 state or production API. |
| `Testagram-backend-` | Migration inventory and the optional bounded Blogger video-feed metadata worker only: fixed-origin feed discovery, signed job handling, bounded scratch manifests, quotas, TTL cleanup, acknowledgments and worker regression tests. | General backend, social APIs, user/session identity, PostgreSQL/MinIO product authority, federation, playback proxy or video bytes. |

## Platform capability backlog and ownership

### X-inspired public conversation

**Preserve existing:** timelines, Following/For You ranking, posts/threads, quote/repost/reply, polls, bookmarks, lists/custom feeds, search operators, saved searches, hashtags/trends, Social Desk, notifications and engagement analytics.

**Remaining work to audit and implement where absent:**
- Conversation-level controls: reply eligibility, quote permissions, hidden replies, mute-thread, author controls, block/mute-aware context and abuse reporting.
- Draft/scheduled publishing with per-member Blogger ownership, provider-semantic validation, retries, idempotency, cancellation and timezone correctness.
- Live audio rooms: actual realtime session/signaling, speaker/listener roles, moderation, reporting, captions/transcripts, recording consent and replay/clip lifecycle. An event card is not a live room.
- Full-archive search only with a privacy-aware indexed backend and honest coverage disclosure; client-loaded feed filters are not historical search.
- Creator/workspace analytics with documented definitions, date windows, exports and privacy thresholds. Reuse existing Creator Studio rather than duplicating it.

**Owners:** Main (product/runtime); Flutter (native UX); API (contracts); Actions Rank and the-algorithm (quality/evaluation); CDN (media/caption compatibility where applicable).

### Quora-inspired knowledge and expertise

**Preserve existing:** question/answer flows, votes, accepted/featured answers, revisions, topic discovery, community discussions, roles and moderation.

**Remaining work to audit and implement where absent:**
- Structured answer citations/references: normalized source URL, title/author/publisher/date, link safety, attribution, preview and removal/archival behavior.
- Expertise identity cards separating self-declared skills, community-endorsed contribution and independently verified credentials; never imply verification without evidence.
- Collaborative knowledge spaces: editors, collections, pinned canonical answers, change history and scoped rules.
- Duplicate-question suggestions and canonical merge/redirect preserving answer attribution, votes, follows and audit history.
- Answer quality signals that include source quality, usefulness and expert participation without treating popularity as truth.
- Accessible long-answer reading mode, table of contents, footnotes, revision diffs and opt-in knowledge digests/unanswered-question discovery.

**Owners:** Main (Q&A records, permissions, citations, spaces and UI); Flutter (native reader/editor); API (schemas/SDK); communitynotes (evidence-quality and contribution-quality evaluation); Actions Rank (contract and regression gates).

### Bluesky-inspired user-directed feeds and moderation

**Preserve existing:** custom feeds, starter packs, pinned feeds, creator/topic curation and mute preferences.

**Remaining work to audit and implement where absent:**
- Feed directory lifecycle: creator identity, description, preview, rules, version history, quality/moderation status, usage, report, ownership transfer and uninstall.
- Feed transparency with stable reason codes, matched rules, source/freshness and user-adjustable ranking controls. Reuse the existing “Why this post?” path and ranking reason model.
- Composable moderation/label lists and subscriptions: issuer, scope, reason, expiry, appeal, trust controls and per-user hide/warn/show overrides.
- AT Protocol interoperability as a separate opt-in programme: DID/handle resolution, OAuth/session security, repository records, lexicons, feed-generator declarations, label services, moderation, rate limits, account-link consent and portability.

**Owners:** Main (feed registry, labels, user preferences, identity linking and routes); Flutter (feed directory/label UX); API (ATProto and feed contracts); federation (protocol-only ATProto adapter and conformance); Actions Rank (cross-protocol and safety gates); the-algorithm (feed ranking research).

### Mastodon-inspired federated social web

**Preserve existing:** ActivityPub/WebFinger, actor/object serialization, signed inbox/outbox primitives, Follow/Accept/Reject/Undo, Create/Update/Delete, Like/Announce, remote-object handling, retries and hashtag tags.

**Remaining work to audit and implement where absent:**
- Explicit Home, Local and Federated timeline modes with source attribution, stable pagination and consistent privacy/block/mute/moderation filters.
- Followed hashtag timelines and topic-level notifications (not merely hashtag discovery).
- Content warnings and sensitive-media preferences: blur/reveal, alt text, safe previews and accessible controls.
- Remote domain mute/block, list membership, follow requests, profile context and trust warnings.
- Account migration with verified alias proof, export, follower redirection and recovery without changing immutable Testagram or ActivityPub IDs.
- Quote visibility/reply policy, authorized-fetch and interaction safety; live interoperability acceptance against real Mastodon/Misskey instances.

**Owners:** Main (execution, identity, persistence, visibility and user controls); federation (protocol and conformance); Flutter (timeline and remote-account UX); API (contracts); Actions Rank (live/interoperability CI and privacy gates).

### Facebook-inspired social graph, groups, Pages, events and commerce

**Preserve existing:** member profiles and follows, communities/groups with roles/governance, Pages, events/RSVPs, Marketplace, Reels/video discovery, creator analytics, moderation and community discussions.

**Remaining work to audit and implement where absent:**
- Group lifecycle depth: invite flows, join approvals, member roles, admin/moderator queues, scheduled group posts, pinned resources, group rules, member directory privacy and group insights.
- Page management depth: multiple authorized managers, role-scoped publishing, post scheduling, page inbox routing, audience insights, action buttons and page-level moderation.
- Event lifecycle: invitations, guest lists/privacy, reminders, waitlists/capacity changes, co-hosts, cancellations/refunds where payments apply, online-event access control and post-event media.
- Reels distribution: opt-in placements in relevant feeds/groups/events, creator attribution, original Blogger source preservation, captions, safety review and deduplicated engagement; no provider quota or forced exposure.
- Albums/stories-like ephemeral sharing only with explicit retention, audience, screenshot/privacy and media-origin semantics; do not add an ephemeral UI without deletion enforcement.
- Local discovery and community recommendations using genuine member-selected location/topic data and privacy thresholds; never fabricate local activity.
- Marketplace trust: seller verification, inventory, order status, delivery, refunds, disputes and provider reconciliation. Marketplace checkout is not creator subscription or creator payout.
- Group/Page insights with aggregate privacy thresholds and export.

**Owners:** Main (group/Page/event/marketplace records, access checks, notifications, feed distribution and moderation); Flutter (native group/Page/event/marketplace UX); API (contracts); Actions Rank (privacy and integration gates); the-algorithm (recommendation quality); communitynotes (contextual trust); CDN (media delivery compatibility).

## Cross-platform shared work

- Account portability/export, device/session management, privacy controls and deletion semantics.
- Real-time notification delivery with preference controls, grouping, retries, expiry and delivery telemetry; native Android push only after credentials/device acceptance.
- Messaging enhancements: group conversations, attachments, voice notes, search, read receipts and typing state. E2EE must remain fail-closed until independently reviewed multi-device key lifecycle, recovery and two-device acceptance pass. Do not label server-side encryption E2EE.
- Accessibility: keyboard and screen-reader semantics, captions/transcripts, alt text, reduced motion, contrast and low-bandwidth mobile behavior.
- Safety: report all relevant entity types, appeals, audit history, anti-spam, account takeover controls, rate limits and block/mute/label enforcement across search, feeds, notifications and federation.
- Retention and creator/community analytics based on real events and privacy-preserving D1/D7/D30 cohorts; never fabricate activity or earnings.

## Delivery sequence

1. **Reconcile evidence:** update stale parity statements against current source, route inventory, schema/migrations, API maturity, Flutter progress and tests. Mark each feature implemented, partial, blocked, unsupported or unverified.
2. **Close high-value product gaps:** conversation controls; structured answer citations/expertise; feed directory and moderation labels; explicit federated timeline controls; group/Page/event lifecycle gaps.
3. **Build protocol capabilities separately:** AT Protocol design and threat model before any identity linking or public runtime; live ActivityPub interoperability tests.
4. **Complete reliable operations:** scheduled publishing, audio rooms, messaging/push, creator entitlements/payouts and media accessibility only with real provider/operational evidence.
5. **Integrate:** API contract first; Main implementation and migrations; Flutter consumer; federation/media/ranking/research library changes where needed; Actions Rank compatibility and quality gates.
6. **Verify:** run repository CI, cross-repository contract tests, security/privacy regressions, real-device tests and live provider checks proportionate to risk.

## Completion ledger

Do not mark overall parity “100%” until every capability has a linked implementation, contract, migration (if needed), tests, consumer integration and release/production evidence. This document allocates ownership and work; it is not itself evidence of feature completion.
