# Testagram hybrid platform feature distribution

**Status:** Source-audited product scope and ten-participant implementation contract: nine core product repositories plus the Data Centre supporting node. This is not a claim that every listed capability is shipped.
**Reference families:** X, TikTok, Bluesky, Mastodon, Facebook, Instagram, Threads and Quora.
**Production authority:** `blogger-and-GitHub-` on Cloudflare Workers/Pages + D1.
**Canonical publishing:** Each member publishes through their own verified Blogger blog.

## Product rule

Testagram is one product with one identity, content, permission, moderation and notification model. The eight platforms are capability references, not separate clones. Do not copy protected branding, proprietary UI, private APIs or source code without an explicit licence and provenance review. Do not scrape those services or require users to link competitor accounts to use native Testagram features.

A feature is complete only when its UI, authenticated Main API, persistence, owner/audience checks, moderation, notifications, deletion/export behavior, accessibility, tests and release gates all agree. A screen, migration, route name, mock or passing isolated unit test is not end-to-end proof.

## 1. Eight-platform feature inventory

### X-inspired public conversation and creator workspace

**Existing source-backed foundations**
- For You / Following / Latest feed modes, feed preferences, ranking and exposure signals.
- Posts, nested replies, threads, likes, reposts, quote posts, polls and bookmarks.
- Lists, custom feeds, topics, hashtags, trends, unified discovery/search and per-user saved searches.
- Profiles, creator pages, DMs, grouped notifications, creator analytics and monetization.
- Social Desk already supports up to eight configurable columns, reorder/add/remove/reset, local fallback and versioned server synchronization. Existing column kinds include Home, Fediverse, Notifications, Trending, Saved, Custom Feeds, Communities and Questions.

**Genuine gaps / partial work**
- Extend Social Desk with saved-search, list-specific and creator-activity columns; do not rebuild the existing workspace.
- Drafts and scheduled posts with per-member Blogger OAuth ownership, retry/idempotency and publish-state reconciliation.
- Thread-level reply permissions, hidden replies, mute-thread and richer quote/reply context controls.
- Live audio rooms: room lifecycle, host/moderator/speaker/listener roles, stage requests, moderation, captions/transcripts, reporting, recording consent and safe recovery. The current Flutter Audio Spaces screen is an explicit unavailable/recovery placeholder, not a working room.
- Complete creator analytics definitions, attribution, time windows, privacy thresholds and export. Existing analytics are foundations, not proof of full parity.
- Indexed full-archive search with bounded cursor pagination; client-side filtering of loaded results must not be advertised as archive search.

### Quora-inspired knowledge network

**Existing source-backed foundations**
- Questions, answers, answer comments/voting, accepted and featured answers, answer revisions/history.
- Topic discovery/follows, related questions, community expertise, discussions, subscriptions, roles, submissions, governance, events, reports and appeals.
- Flutter has a substantial Knowledge Hub and question/answer flows.

**Genuine gaps / partial work**
- Structured citations/references on answers: normalized URL, source title/publisher/date, attribution, link safety, source preview and citation rendering.
- Expert identity cards that distinguish self-declared expertise, community endorsements and independently verified credentials. Never imply verification from a bio or popularity.
- Collaborative knowledge spaces with editors, contributor permissions, topic rules, curated collections, pinned canonical answers and audit/version history.
- Duplicate-question detection and moderator/author-approved canonical merging with redirects while preserving answer attribution, votes and history.
- Question-scoped answer quality signals and sort modes (recommended, newest, useful), preserving chronological access and avoiding popularity-as-truth.
- Long-answer reader mode with table of contents, citations, revision diffs and accessible footnotes.
- Opt-in knowledge digests and unanswered-question discovery with anti-spam controls.

### Bluesky-inspired user-directed discovery and protocol portability

**Existing source-backed foundations**
- Custom-feed creation/editing, follow/pin controls, creator/topic lists, shareable starter packs, followed/muted topics and creators, keyword mutes and personalized feed preferences.
- Unified discovery across eligible Blogger and Fediverse public inventory.

**Genuine gaps / partial work**
- Feed transparency: explain why each item appears, matching rules, freshness, source, user-selected ranking signals and safe controls to tune or dismiss.
- Feed directory metadata: owner, purpose, quality, moderation policy, version history, usage, report, transfer and deletion controls.
- Composable moderation-label lists/subscriptions with issuer, provenance, scope, expiry, appeals and per-user overrides.
- A public, versioned label vocabulary for spam, impersonation, sensitive media and topic labels. Labels inform users; they do not silently replace local legal, account or moderator decisions.
- A separately engineered AT Protocol adapter: DID/handle resolution, OAuth/session security, signing/key custody, repository/record semantics, lexicons, feed-generator declarations, relay/Jetstream ingestion, label services, moderation, rate limits, deletion/portability and conformance tests. ActivityPub actors are not AT Protocol DIDs. No Bluesky interoperability claim until real conformance is demonstrated.

### Mastodon-inspired federated social web

**Existing source-backed foundations**
- ActivityPub actor documents, WebFinger, signed inbox/outbox, Follow/Accept/Reject/Undo, Create/Update/Delete, Like and Announce.
- Remote actor/object persistence, deduplication, retries, dead-letter delivery, instance/NodeInfo discovery and moderation-aware public discovery.
- Remote media attribution and rights-gated, member-initiated import to that member's own Blogger blog.

**Genuine gaps / partial work**
- Separate Home, Local and Federated timelines with provenance, visibility-aware cursor pagination and block/mute enforcement.
- Followed-hashtag timelines and topic notifications, not only a hashtag directory.
- Content warnings and sensitive-media controls: blur/reveal, alt text, captions, safe preview and account preferences.
- Scheduled posts, drafts, poll expiry and account publishing defaults.
- Domain mute/block, remote-account lists, follow requests, remote profile context and trust warnings.
- Account migration with alias proof, follower redirection, export/recovery; immutable local user and actor IDs must never be silently changed.
- Quote visibility/reply policy controls and authorized-fetch behavior.
- Live acceptance against real Mastodon-compatible instances; static serialization tests alone are insufficient.

### Facebook-inspired communities, pages, stories, events, live and commerce

**Existing source-backed foundations**
- Community discussions, memberships, roles, submissions, governance, moderation and community events with creation, RSVP, attendance visibility and cancellation.
- Page experience and page studio surfaces.
- Marketplace discovery, seller listings, product questions/reviews, collections, carts, orders, seller insights and Blogger media selection.
- Direct messages, social posts, profiles, notifications, video/reels and short-form feed foundations.

**Genuine gaps / partial work**
- Stories are implemented in Main: member-owned 24-hour text/media Stories, public and followers-only text audiences, verified Blogger media references for public Stories, view receipts, owner-only paginated viewer lists, reactions, owner deletion and expiry. Main PR #914 adds single-Story detail and reaction removal; Main PR #915 adds an opt-in owner-only archive and protects archived records from expiry cleanup. The archive D1 migration is explicit and has not been applied to production. Remaining gaps include close-friends lists, replies, stickers/polls, Highlights, owner-controlled resharing and safe private-media delivery.
- Live video: scheduled/live/ended lifecycle, creator broadcast ingest, viewer playback, moderation, chat, captions, safety controls and bounded temporary ingest. Do not confuse an event meeting URL or a static live card with actual broadcasting.
- Group completeness: public/private/hidden discovery, join requests/invites, membership questions, pinned rules/content, admin/moderator roles, post approval, recurring events, group insights, member safety and export/deletion.
- Page completeness: owner/admin/editor roles, page identity/branding, publishing permissions, followers, action buttons, insights, events and product catalogue links. Existing member profiles or page styling are not automatically a complete Page product.
- Event lifecycle: recurring events, invitations, waitlists/capacity, reminders, co-hosts, agenda, updates, cancellation/refunds where applicable and post-event media/recap.
- Marketplace completeness: seller onboarding/trust, inventory, variants, saved searches, location-aware discovery, buyer/seller messaging, order lifecycle, dispute/refund handling, delivery status and fraud controls. Keep money movement behind existing approved payment/ledger contracts; do not invent payment success.
- Messaging improvements: group conversations, message requests, attachment safety, edit/delete/report, read receipts and notification controls, only where the Main API supports each operation.

### TikTok-inspired short-form video, creator tools and LIVE

**Existing source-backed foundations**
- Vertical Reels/Watch feed with For You, Following and Latest modes, topic filtering, creator-aware discovery, watch history and visibility-aware autoplay.
- Native Blogger video playback, captions, source-owner attribution and creator profiles.
- Creator analytics, content discovery, notification controls, marketplace product listings and personalized ranking foundations.

**Genuine gaps / partial work**
- Real creator-owned video ingestion: local preview is not an upload, and the current Blogger video path still requires the member's native Blogger editor. Complete an approved, verified ingestion path without introducing a permanent VPS or third-party media origin.
- Creator playlists/series with ordered episodes, access rules, progress and completion state.
- Permissioned Duet/Stitch-style collaboration: source-owner opt-in, clip-range permissions, attribution, original-post linkage, revocation/takedown propagation and moderation. Never download or rehost another creator's video without authorization.
- LIVE broadcasting: scheduled/live/ended lifecycle, multi-host/guest roles, real-time chat, moderation, captions, safety/eligibility rules, consent and bounded media lifecycle. This remains blocked until the ingest, delivery, moderation and operational design is approved and tested.
- Creator camera/effects and sound tools must use original or properly licensed assets; do not copy TikTok's proprietary effects or assume music rights.
- Gifts, paid Series and creator rewards remain blocked until creator-payment compliance, ledger, recipient verification and payout execution are independently approved.

### Instagram-inspired visual storytelling and creator collaboration

**Existing source-backed foundations**
- Multi-image posts, member-owned media, Reels, creator/member profiles, profile branding, hashtags, insights foundations and Marketplace product discovery.
- Shared Blogger media picker and verified member-owned media selection for supported public surfaces.

**Genuine gaps / partial work**
- Ephemeral Stories are implemented end-to-end in Main through the dedicated Stories domain and API; they are separate from ordinary community-post highlights. The current audience/media policy deliberately keeps followers-only stories text-only because Blogger-hosted media is publicly reachable.
- Remaining Stories gaps: close-friends/private audience lists, replies, stickers/polls, Highlights, owner-controlled resharing, and safe private-media delivery. Owner-only paginated viewer lists, reactions, expiry/deletion, single-Story detail and the opt-in owner-only archive are merged in Main (PRs #914 and #915). The Story archive D1 migration remains a separate explicit operator-approved action and has not been applied to production.
- Collaborative/co-authored posts with explicit invitations, acceptance, ownership attribution, edit permissions, notification and takedown behavior.
- Creator broadcast channels and announcement subscriptions with clear posting/member roles, opt-in notifications, mute/leave and moderation controls.
- Product tags and creator/brand collaboration disclosure integrated with the existing Marketplace; paid placement must be labeled and cannot silently influence organic ranking.
- Advanced photo editing, filters and layout tools should be original Testagram capabilities, not copied proprietary Instagram assets or effects.
- Private messaging remains disabled for new sends until verified device-to-device end-to-end encryption is implemented; do not expose group messaging as ready before that gate passes.

### Threads-inspired conversation controls and personalized feeds

**Existing source-backed foundations**
- Text-first posts, nested threads, replies, quote posts, topics, custom feeds, saved searches, Social Desk columns and ActivityPub/Fediverse discovery.
- User-directed feed preferences and ranking explanations on the web surfaces.

**Genuine gaps / partial work**
- Per-post reply and quote controls: everyone, followed accounts, mentioned accounts or author-approved replies, with server-side enforcement on create, quote and notification paths.
- Reply approval queues, filtered reply views and thread-level mute controls with author/moderator audit history.
- Profile topic cards and richer topic-to-community navigation without creating duplicate topic systems.
- Time-bounded feed-intent controls: let members request more/less of topics or creators, set expiry and inspect/reset active preferences; keep chronological Following available.
- Shareable public custom-feed metadata, feed provenance, moderation policy, version history and safe import/export.
- Group conversations and richer messaging controls only after the same verified E2EE, device lifecycle, block/report, attachment-safety and deletion requirements are met.
- ActivityPub interoperability remains distinct from AT Protocol. Threads' Fediverse sharing does not make ActivityPub actors into AT Protocol DIDs or prove Bluesky compatibility.

## 1A. Forensic integration findings that change the gap classification

- **Social Desk is not missing:** Main already has an eight-column configurable workspace with account-scoped local/server persistence, version conflict reconciliation, keyboard controls and reorder/drag support. Extend its column types; do not replace it.
- **Feed explanations are partially implemented:** Main computes per-item ranking reasons and both the Home feed and Social Desk render them. This web capability is already present and must not be rebuilt. Flutter still needs a verified equivalent contract/UI.
- **Stories status:** Main PR #914 and archive PR #915 are merged. Main has dedicated `/api/stories` handlers, D1 records for Stories/views/reactions/archive, 24-hour feed expiry, audience and bilateral-block checks, verified member-owned Blogger media references, idempotent view receipts, reactions, owner deletion, single-Story detail, reaction removal, owner-only viewer pagination and opt-in owner-only archive. The archive migration is explicit and is not yet applied to production. Followers-only Stories remain text-only because Blogger media URLs are publicly reachable. Flutter PR #309 adds a native Stories strip/viewer, reactions, owner-only viewers and archive UI; its exact-head analysis, widget/API tests, Android artifact builds/uploads and fusion checks must pass before merge. Native Story drafts and media creation from the Blogger library remain separate gaps.
- **Audio Spaces are not end-to-end:** Flutter explicitly renders an unavailable/recovery placeholder and says the Main API does not expose Audio Spaces or payment reconciliation. Legacy wallet/audio-space migrations and capability code are migration evidence, not proof that the production Main API can serve rooms.
- **Facebook Page/Group/Event/Marketplace foundations exist, but each still needs route-to-screen-to-persistence acceptance.** A page directory, event card or marketplace listing alone is not a complete Facebook-style lifecycle.

## 2. Ten-participant responsibility and delivery map

| # | Repository | Owns in this programme | Explicit boundary |
|---|---|---|---|
| 1 | `Trendyzima/blogger-and-GitHub-` | Product UI, Cloudflare Worker, D1, canonical identity/authorization, Blogger-owned publishing, social/knowledge/community/story/event/marketplace/live orchestration, moderation, notifications and API handlers. | Sole production runtime and canonical product authority. No central Blogger publishing account or permanent VPS media origin. |
| 2 | `Trendyzima/testagram-flutter-client-` | Android UX for all feature families: feeds, workspace, Q&A, groups/pages, stories, live, commerce, federation, safety and accessibility. | Client only. No direct database, protocol credentials, ranking authority or permission decisions. Use Main API only. |
| 3 | `Trendyzima/testagram-api` | Versioned OpenAPI, schemas, SDKs, event contracts, route maturity, compatibility and cross-repo feature acceptance registry. | Contract plane only; not a runtime gateway or database. |
| 4 | `Trendyzima/actions-rank` | Reproducible ranking evaluation, feed quality/fairness/diversity tests, feature wiring checks, immutable source pins and cross-repository CI. | Evaluation/orchestration only; no production feed API, D1 access or member data. |
| 5 | `Trendyzima/federation` | ActivityPub/Mastodon protocol primitives and conformance; separate AT Protocol adapter and test fixtures after identity/security design approval. | Protocol library only. Main retains identity, visibility, blocks, moderation and canonical content. Do not conflate ActivityPub and AT Protocol. |
| 6 | `Trendyzima/cdn-` | Blogger-origin compatibility, authorized byte delivery contracts, range/cache behavior, safe media URL validation, purge/expiry and media smoke tests. | Not a new permanent media origin. Blogger remains canonical for member-published media; CDN cannot grant access. |
| 7 | `Trendyzima/the-algorithm` | Approved, adapted ranking/candidate algorithms for feeds, creator/topic discovery and media recommendations; reason codes and deterministic bounded ordering. | Ranking only. Do not bulk-copy or deploy upstream components without provenance/licence/security review. Never authorise visibility or own user records. |
| 8 | `Trendyzima/communitynotes` | Collaborative context-note scoring/reputation research and evaluation, adapted behind Testagram-owned contracts for disputed/misleading-content context. | Advisory context layer, not a truth oracle or automatic account/content enforcement authority. Human review, provenance, appeals and bias evaluation remain required. |
| 9 | `Trendyzima/Testagram-backend-` | Forensic source of legacy capabilities, migration tests/contracts and the explicitly bounded temporary video-ingestion/staging role while functionality moves to Cloudflare. | Not a competing production backend. No new general-purpose product runtime; no permanent media origin. Temporary video data must have quotas, TTL cleanup and observable reclamation. |
| 10 | `Trendyzima/Testagram-data-centre-` | Data-lifecycle, migration, retention, recovery, deletion, privacy and resource-boundary conformance fixtures; forensic source inventory and reusable contracts after review. | Supporting verification repository only. No production runtime, public API, identity/session authority, independent database, permanent media origin or VPS service. |

### Cross-repository ownership for each major workstream

| Workstream | Primary implementation | Required collaborators |
|---|---|---|
| X workspace, scheduled posts, threads, analytics | Main | Flutter, API, actions-rank |
| Quora citations, expert identity, knowledge spaces, question merge | Main | Flutter, API, communitynotes (only for evidence/context scoring where appropriate), actions-rank |
| Bluesky feed controls and moderation labels | Main | Flutter, API, actions-rank |
| AT Protocol interoperability | federation | Main, API, Flutter, actions-rank |
| Mastodon timelines, tags, CWs and account controls | Main | federation, Flutter, API, actions-rank |
| Facebook groups/pages/events/stories/live/marketplace | Main | Flutter, API, CDN, actions-rank |
| Stories and live media delivery | Main | Flutter, API, CDN, legacy backend only for bounded ingest migration/staging |
| Feed explainability and quality | Main + the-algorithm | actions-rank, API, Flutter |
| Community context notes | Main | communitynotes, API, Flutter, actions-rank |
| Legacy feature migration and temporary video staging | Main | Testagram-backend-, API, CDN, Flutter, Data Centre (read-only migration/retention conformance) |
| Data lifecycle, migration, retention, deletion and recovery conformance | Data Centre (fixtures and boundary checks) | Main, API, Actions Rank, CDN, Testagram-backend- |

## 3. Shared cross-platform requirements

Every content type and interaction must share:
- Stable Testagram IDs, typed content semantics, explicit audience/visibility, reply/quote permissions, edit/version history and deletion tombstones.
- Authentication, owner scoping, block/mute/report, rate limits, spam/abuse controls, moderation review, appeals and immutable audit trails.
- Idempotent writes, durable outbox jobs, bounded retries, cursor pagination, duplicate suppression and observable failures.
- Notification preferences, grouping, deduplication, quiet hours and delivery retries.
- Search/discovery indexing that respects privacy, deletion and moderation.
- Accessibility: keyboard/screen-reader operation, alt text, captions/transcripts, content warnings, reduced motion and clear loading/error/empty/offline states.
- Export/deletion and cross-device consistency.
- Desktop web and Flutter parity for user-critical journeys.

## 4. Implementation order and definition of done

1. **Audit and reuse:** trace each existing UI, handler, D1 table/migration, API schema, Flutter call site, test and release workflow. Mark each capability `implemented`, `partial`, `missing`, `unsupported` or `blocked`; do not infer completeness from filenames.
2. **Complete existing partials:** close missing API/UI/authorization/persistence/moderation/notifications/deletion paths before adding new surface area.
3. **Ship native Testagram gaps:** scheduled publishing, feed explainability, knowledge citations/expert context, group/page completeness, stories and advanced marketplace workflows.
4. **Ship real-time features:** audio rooms and live video only with proven signaling/ingest, moderation, captions, consent, safety and bounded media lifecycle.
5. **Protocol work:** AT Protocol as a separate staged adapter, beginning with read-only discovery and conformance; outbound actions only after security and deletion semantics pass.
6. **Cross-device and production acceptance:** run Main API, D1 migration, Flutter device, desktop, federation and media tests; verify real staging user journeys and production configuration before release.

No phase is complete on documentation alone. Do not apply production migrations, expand OAuth scopes, change payment flows or deploy new production services without the existing release approvals. Keep all changes narrow and preserve working code.
