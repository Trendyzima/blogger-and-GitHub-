# Testagram scale and social integration engineering contract

Status: engineering target and acceptance contract. This document does not claim a measured million-member capacity or authorize a production deployment.

## Runtime ownership

- Main is the only production runtime: Cloudflare Workers/Pages and D1.
- Flutter is a client of Main's versioned/public API.
- testagram-api owns OpenAPI, schemas, SDK compatibility and route maturity.
- federation owns ActivityPub/WebFinger protocol primitives and conformance only.
- cdn- owns Blogger-origin compatibility fixtures only.
- actions-rank owns immutable source pins, synthetic ranking evaluation and CI only.
- Blogger remains each member's own canonical public media host. Do not add a second runtime, VPS, media bucket, proxy, or central publishing blog.

## Capacity objective and measurement

"Millions of users" means a design target for registered accounts and sustained growth, not millions of simultaneous requests. Before claiming capacity, run repeatable staged tests at 1k, 5k and 10k peak requests/second with realistic read/write mixes, then increase only while SLOs and provider limits remain healthy. Record region, dataset size, cache state, concurrency, request mix, error rate, p50/p95/p99, D1 rows read/written, CPU/subrequest usage, queue age, Blogger API quota and recovery behavior.

Initial engineering SLO targets (to be validated, not represented as current production measurements):
- Auth start/callback and session refresh: 99.9% monthly availability; p95 below 500 ms excluding Google consent/provider latency.
- Cached public feed reads: p95 below 800 ms at the edge.
- Writes: durable acknowledgement only after the canonical D1 transaction/outbox record commits; retries must be idempotent.
- Background sync/federation: no lost jobs; bounded retry and visible oldest-job age.
- Private data: zero cross-member cache or query leakage; fail closed on authorization uncertainty.

## Scale invariants

1. Every list endpoint uses bounded cursor/keyset pagination with a stable deterministic tie-breaker. No unbounded `OFFSET`, `SELECT *` feed scan, or unbounded response body.
2. Every hot query has an explain-plan-reviewed composite index. Indexes must match the actual tenant/visibility filter and order; do not add speculative indexes without migration tests.
3. Public cache keys include normalized resource identity and all visibility-affecting dimensions. Never cache authenticated/private responses in a shared cache. Opaque OAuth/video tokens are never cache keys or public cache values.
4. Mutations use idempotency keys or canonical unique constraints. Client retries must not duplicate posts, reactions, payments, upload jobs, notifications or federation deliveries.
5. Work that can outlive a request is persisted before acknowledgement and dispatched in bounded batches with leases, retry-after, exponential backoff, dead-letter/terminal states and reconciliation. `waitUntil` is best-effort acceleration, not durable storage.
6. Rate limits are multi-dimensional: IP, authenticated member, route class, provider and abuse risk. Cloudflare edge limiters are fast admission controls; D1 is not the high-volume per-request global counter. Missing bindings must be visible in health/telemetry and production release checks.
7. Provider failures are isolated. Google/Blogger, remote ActivityPub servers and optional discovery sources cannot block local sign-in, local publishing, or feed reads.
8. D1 work is bounded: select required columns, batch related writes, cap page sizes and background batches, use indexes, avoid N+1 queries, and monitor rows read/written and query latency.
9. Media bytes remain on Blogger. Main handles authorization, metadata, verification and redirects only; clients stream direct verified Blogger media with range support.
10. Multi-region edge execution does not imply globally consistent writes. Keep member identity, uniqueness, payment ledger and canonical post ownership transactions on the authoritative D1 path; do not invent eventual-consistency semantics for these records.

## Social product capability map

These are product capabilities inspired by familiar interaction patterns, not claims of official integrations with those companies and not permission to copy their branding.

| Pattern | Testagram-owned capability | Required end-to-end path |
|---|---|---|
| X-style public conversation | short posts, threaded replies, quote/repost, bookmarks, polls, topic/hashtag discovery, creator profiles | Flutter/web composer → Main authorization + canonical write → feed/profile/detail → engagement counters/notifications → moderation/deletion |
| Quora-style knowledge | questions, topic follows, answers, accepted/best answer, answer ranking and creator attribution | question composer → Main Q&A persistence → topic/question discovery → answer/reply/accept flow → notifications, search and profile activity |
| Mastodon and Elk | ActivityPub accounts, follows, posts, replies, boosts, likes, inbox/outbox, remote discovery | stable Testagram actor → WebFinger/ActivityPub → authenticated bounded inbox → deduplicated activity store → durable outbound delivery → local feed/moderation |
| Bluesky | AT Protocol identity, repo records, feed generators and Jetstream/relay ingestion | NOT currently covered by the ActivityPub adapter. Requires a separately reviewed ATProto adapter, identity/linking consent, signing/key custody, record mapping and conformance suite before any integration claim. |
| Bluesky-inspired native experience | member-curated custom feeds, starter packs/creator bundles, user-controlled moderation labels and quote posts | Testagram-owned discovery, follow graph, moderation preferences and Blogger quote publishing; no ATProto account sync is implied |
| Facebook-style communities/pages/events | member-owned Pages, Groups, discussion spaces, events, moderation and marketplace discovery | Main community/page/event services → membership and audience checks → feed/search/notifications → Flutter screens and moderation |
| Short-form creator experience | vertical video/reels-style discovery, captions, creator controls, safe autoplay and watch progress | Blogger-owned post/media → Main public video index → Flutter/web native player → watch/exposure signals → Main ranking and Actions Rank evaluation |

## Delivery sequence

### Phase A — auth and identity reliability
- Keep Google OIDC as the Main-owned mobile identity provider.
- Validate state/nonce/PKCE, one-time callback/code use, session rotation, replay revocation, logout and secure storage.
- Blogger authorization remains a separate provider grant and may belong to a different Google identity.
- Recovery/verification deep links must preserve intent and explain unsupported flows; never silently discard tokens or show a false success state.

### Phase B — feed and interaction throughput
- Audit route inventory against actual Main handlers and Flutter call sites.
- Convert high-volume feed, search, notifications, comments, followers and profile activity lists to bounded keyset cursors.
- Review query plans and indexes against real SQL.
- Add idempotency and transactional outbox coverage to every externally retried write.
- Cache only public, visibility-invariant material and invalidate by canonical post/member version.

### Phase C — background work and federation
- Persist jobs before returning success.
- Use lease-based bounded workers, jittered exponential retry and poison-job isolation.
- Enforce per-member and per-remote-host delivery budgets.
- Keep local publishing successful when a remote host is down.
- Reconcile stale jobs and expose oldest pending age, retry counts and dead-letter totals.

### Phase D — capacity proof
- Seed synthetic members/posts/communities/follow graphs at million-account scale without importing real member data.
- Run cold-cache and warm-cache tests, hot-creator fanout tests, celebrity-account write contention, remote-host outage tests and provider-quota throttling.
- Test backup/restore and D1 migration duration on production-sized synthetic data.
- Publish a capacity report with measured safe throughput and bottleneck-specific remediation before stating any capacity number.

## Release gates

No capacity claim or social integration is complete because a route returns HTTP 200. Acceptance requires the whole user journey, persisted data, authorization/visibility, retries, notifications, moderation, deletion, pagination, Flutter/web parity and automated contract tests. No production migrations or binding changes are applied by this document alone.

## Repository-backed social feature audit

The following implementation surfaces are present in the current six-repository source tree and are the starting points for end-to-end acceptance. Presence of a screen or module alone is not a production-complete claim.

| Product pattern | Main implementation surfaces | Flutter implementation surfaces | Existing regression coverage |
|---|---|---|---|
| X-style conversations | `src/x-social-experience.css`, `src/x-social-refresh.css`, `src/social-feed-ranking.ts`, `src/polls.tsx`, post engagement and conversation handlers | `lib/features/threads/threads_screen.dart`, `lib/features/feed/feed_screen.dart`, `lib/features/posts/post_detail_screen.dart` | social engagement, post views, Home hierarchy, Social Desk and conversation persistence suites |
| Quora-style knowledge | question/answer discovery, community knowledge and discussion modules | `lib/features/knowledge/knowledge_hub_screen.dart` | question-answer discovery, answer sorting, knowledge network and community discussion suites |
| Mastodon/Elk-style federation | `src/federation.tsx`, `worker/federation.ts`, stable actor/WebFinger and inbox/outbox handlers | `lib/features/federation/federation_settings_screen.dart`, `remote_author_subscriptions_panel.dart`, `remote_post_detail_screen.dart` | federation identity, signature, inbox, delivery reliability, media and runtime integration suites |
| Facebook-inspired communities/pages/events | `src/community-events.tsx`, `src/member-pages.tsx`, `src/marketplace.tsx`, `src/community-intelligence.ts` | community/knowledge, profile, discovery and events journeys | community governance, discussions, events, roles, submissions, marketplace and moderation suites |
| Bluesky-specific protocol | No AT Protocol adapter is present in the approved Federation contract | No Bluesky ATProto identity/session flow is claimed | Must remain marked unsupported until a separately designed adapter and conformance suite exist |

## End-to-end definition of done

For every social feature, CI and device/browser acceptance must trace: route/deep link → screen state → authenticated Main API call → server authorization and audience check → durable D1 write → feed/profile/search visibility → engagement/notification side effects → pagination and retry behavior → moderation/block/delete propagation. Cross-device tests must confirm the same canonical member/post IDs and no duplicate records.

For remote federation, additionally verify signature authentication, actor ownership, audience preservation, deduplication, bounded delivery retries and remote outage isolation. For native social interactions, no external platform login or scraping is implied; Testagram owns its own data and member consent.
