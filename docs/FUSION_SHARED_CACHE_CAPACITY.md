# Fusion shared-cache capacity plan

Status: implementation contract and measurement target. The canonical API policy is `Trendyzima/testagram-api/docs/SHARED_EDGE_CACHE_CONTRACT_V1.md`. This document does not claim production cache activation or measured 100K-user capacity.

## Objective

Make shared edge caching the default delivery path for every response that is safe to share. The objective is to make repeated public reads reuse a common edge representation instead of repeating Worker, D1, Blogger, or VPS work.

"100% cache use" means:
- 100% of eligible public, non-personalized GET/HEAD routes are assigned an explicit shared-cache policy.
- 100% of immutable, content-addressed static assets are cache-first and long-lived.
- Every ineligible route is explicitly marked private/no-store, rather than accidentally uncached.
- Cold misses, revalidation, eviction, and regional cache misses remain possible. A 100% cache-hit ratio is not technically honest or guaranteed.

The Main Worker response wrapper supplies both browser `Cache-Control: no-store` and `Cloudflare-CDN-Cache-Control: no-store` by default. Safe public routes must deliberately override both headers; private, personalized, authentication and mutation responses cannot accidentally become shared-cacheable.

## Fusion ownership

| Organ | Cache responsibility |
|---|---|
| Main | Sole runtime authority; classifies public vs private data, creates cache keys, emits response directives, owns mutation invalidation and privacy decisions |
| API | Canonical cacheability, representation, key and invalidation contracts |
| CDN compatibility | Tests cache semantics, validators, range behavior and privacy isolation; it is not a deployed proxy or media origin |
| Flutter | Reuses local public immutable content and conditional requests; never shares account-scoped cache entries |
| Actions Rank | Verifies cross-repository cache contract and measures regressions |
| Federation | Only public objects eligible after Main's visibility checks; remote/private content never enters shared cache |
| Algorithm | Produces deterministic public ranking inputs; personalized ranking output is not shared |
| Community Notes | Public attribution/context only when moderation and visibility permit |
| Backend/VPS | No general-purpose cache, no D1 mirror and no media-byte cache; retains only bounded temporary video metadata/staging |
| Data Centre | Retention, deletion and privacy conformance; verifies that cache invalidation cannot resurrect deleted/private data |

## 15,000-user shared-cache target

The target for a popular, eligible public representation is one canonical shared cache entry reused by at least 15,000 distinct users. This is a scale target, not a hard per-entry user limit and not evidence that 15,000 users have already been measured. The CDN may serve substantially more consumers where demand and edge capacity permit. A cache entry is keyed only by canonical public representation inputs (route, schema version, normalized bounded query/page, public feature flags and, where safe, a durable content generation). Never include viewer IDs, cookies, Authorization, session identifiers, follows, blocks, private membership or viewer-specific engagement flags.

The current `caches.default` feed-engagement aggregate cache is inside the Worker. It can reuse one aggregate object across users and reduce repeated D1 aggregate queries, but every request still invokes the Worker. It is not the Worker-independent CDN delivery path and must not be counted as a Worker bypass. The 15,000-user target applies to the shared representation at the CDN serving layer once an independently served public route is implemented and verified. Do not promote `/api/public/posts` to shared CDN caching until all generation, privacy, deletion, ownership and moderation invalidation gates below pass.

Measure this target with synthetic and staged load: distinct consumers, same canonical cache key, CDN HIT ratio by region, Worker invocation count, origin requests, stale age, invalidation propagation and privacy-isolation tests. Do not infer 15,000 users from a unit test or a cache-hit ratio alone.

## Cache classes

### A. Immutable public assets
- Fingerprinted build files only: JS, CSS, fonts, WASM and images with content hashes.
- Browser and CDN: long-lived immutable caching.
- Cache key: exact canonical fingerprinted URL.
- No query-string stripping unless the asset build contract proves the query is irrelevant.
- Deployments publish new fingerprints; old versions expire naturally.

### B. Public shared discovery
Eligible only when the complete response is independent of cookies, Authorization, user identity, follows, blocks, private groups, moderation state and per-user ranking.
- Examples: public topic aggregates and verified public Blogger feed pages.
- Use canonical normalized query keys, bounded page sizes, response validators and explicit short freshness.
- Use stale-while-revalidate only where stale data cannot expose newly private/deleted content.
- Keep empty/error responses out of long-lived caches.
- Coalesce same-isolate cold misses; do not mistake this for global single-flight.

### C. Unified public posts
The `/api/public/posts` route now reuses a generation-keyed Worker Cache API representation after reading the durable D1 generation. It deliberately remains `no-store` to browsers and the shared CDN because it combines mutable D1 rows with account privacy and connected-blog ownership. Local Worker cache reuse reduces feed-query work, but does not bypass Worker invocation and does not prove global CDN eviction. The cached representation has a 60-second Worker Cache API lifetime and each request performs one indexed D1 generation-row read before lookup; a generation change selects a new key. If the generation cannot be read, the route fails closed rather than serving a stale VPS snapshot. Do not turn on shared CDN caching for this route until all of the following are true:
1. Every publish, edit, delete, unpublish, blog disconnect/revocation, privacy change, moderation change and ownership change advances a durable public-feed generation.
2. The generation update is atomic with the authoritative mutation, or a durable outbox makes invalidation retryable.
3. Every cache key includes that generation and normalized pagination/feature flags.
4. The CDN's serving layer can never return an older generation after the client has observed the new generation.
5. A negative/empty response cannot mask a new post after indexing.
6. Tests prove a private/delete transition cannot be served from an old public cache entry.

Until these gates pass, keep browser/CDN response caching disabled. The generation-keyed Worker cache is an internal optimization only. This is an intentional security and correctness boundary, not an oversight.

### D. Personalized and private data
Always private/no-store:
- login, logout, token refresh, account state and Blogger OAuth;
- Following/home feeds with personalized ranking or relationship filters;
- likes, reposts, poll votes, bookmarks, comments, messages, notifications and inbox;
- follower-only/private communities, stories, profile controls and private media;
- payment, commerce, moderation and administrative state;
- signed/token-bearing media/player URLs.

Public aggregate counts may be cached only after separating them from viewer-specific flags (liked, reposted, voted, blocked, followed) and proving their invalidation semantics.

### E. Media
- Immutable public static assets may use CDN caching.
- Blogger-hosted media remains on its canonical member-owned Blogger origin.
- Do not cache signed player URLs, private media, token-bearing URLs or authorization responses.
- Do not create a VPS/R2/Redis/other binary cache or permanent media origin as a shortcut.

## Cache-key contract

A shared key must contain:
- canonical host and route;
- schema/representation version;
- normalized and bounded pagination;
- all response-shaping public feature flags;
- public-feed generation where generation-based caching is enabled.

It must not contain or depend on:
- Cookie, Authorization, session IDs, user IDs, email, follower graph, private group membership or per-user ranking state.

Never remove parameters from a cache key until tests prove they do not change the representation. Never cache a response that varies by identity.

## Request-path target

For a warm, popular, eligible public representation:
1. Browser requests canonical public URL.
2. Cloudflare edge cache serves the shared representation before Main executes, where the deployed route/cache configuration supports this.
3. On a miss, Main performs one bounded read and emits a validated cacheable response.
4. Concurrent same-isolate misses coalesce.
5. Cache freshness expires or is invalidated by a verified mutation.
6. Clients use ETag/If-None-Match where the endpoint supports validators.
7. Main records HIT/MISS/STALE/BYPASS and the origin-work avoided.

Worker Cache API hits alone do not bypass Worker invocation. Do not count them as CDN bypasses in capacity calculations. Browser/service-worker hits are per-device and must be reported separately from shared edge hits.

## VPS cost boundary

The Instabox VPS is not the global cache. It remains a bounded, operation-specific continuity and temporary video metadata staging lane. It must not become:
- a generic cache for all API responses;
- an unrestricted D1 mirror;
- an origin for private/personalized data;
- a permanent Blogger media origin;
- a write-through cache that accepts unbounded traffic.

Any temporary metadata journal must be idempotent, owner-scoped, quota-bounded, expiring, and replayed into D1 only after Main revalidates the operation.

## Capacity model

For each resource, measure separately:
- edge requests and shared-cache HIT/MISS/STALE/BYPASS;
- Worker invocations and CPU time;
- D1 rows read/written and query latency;
- Blogger upstream requests and provider quota;
- bytes served from edge, Worker, Blogger and VPS;
- active users, concurrent sessions and request distribution.

For a public route:
`origin_requests = edge_requests × (1 - verified_edge_hit_ratio) + revalidations + cold_misses`

For Worker capacity, count only requests that actually execute Main. A Worker Cache API HIT is still a Worker invocation. Do not subtract it from Worker requests.

Set a measured target of at least 95% shared-edge HIT for warm, cacheable public traffic, then raise it toward 99% after invalidation and privacy gates pass. This is a target, not a promise. Keep an operating reserve of at least 30% for bursts, cache churn, regional misses and background work.

The 100K DAU target must pass a 24-hour workload model and a peak-concurrency test using observed request mix. The free-tier arithmetic is a design constraint, not proof that free plans can sustain 100K DAU. If measured quotas or bandwidth are insufficient, degrade optional work safely or obtain more capacity; never silently break authentication or Blogger sync.

## Acceptance gates

- Every API GET/HEAD route appears in a cache inventory and has an explicit cache class.
- 100% of public cacheable route responses carry tested cache directives and normalized keys.
- 100% of private/personalized routes return private/no-store and never enter shared cache.
- Cache HIT does not execute D1 or Blogger origin work.
- Cold-miss concurrency is bounded; no unbounded origin stampede.
- Privacy, delete, disconnect, moderation and ownership revocation tests cannot serve stale public data after the documented revocation boundary.
- CDN, Worker, browser and service-worker hit ratios are reported separately.
- 24-hour 100K-DAU simulation remains within the declared operating reserve for Worker, D1 and Blogger quotas.
- No production claim until the deployed configuration and real response headers/metrics verify it.


## Secret-minimized invalidation and trust

Caching must not introduce another fleet of long-lived credentials.

- Do not add a cache-purge API token, shared cache HMAC key, static inter-service bearer token, or secret embedded in a cache key.
- Public cache keys contain only public representation identity and schema/generation versions. They never contain credentials or user identifiers.
- Cache-policy and key construction are deterministic code shared through the API contract; Actions Rank validates the contract in CI using repository-scoped GitHub permissions, not a runtime cache secret.
- Mutation-side invalidation must be recorded atomically with the authoritative D1 mutation using a durable outbox/generation record. A retryable event is not considered delivered until its consumer acknowledges the matching generation.
- A future global purge consumer must use short-lived workload identity if the platform supports it. Do not substitute a permanent shared secret merely to automate purge.
- Worker Cache API deletion is local to the executing cache location and is not proof of global CDN invalidation.
- Until a global, authenticated, secret-minimized revocation mechanism is available and tested, mutable unified posts remain no-store at the browser/CDN layer. Do not weaken privacy to achieve a headline cache-hit target.

The public Blogger feed revision endpoint now supports weak ETags and If-None-Match/304 responses, with 15-second Worker Cache API freshness and 30-second shared-edge freshness. This reduces response bytes for unchanged revisions; it does not claim that conditional requests bypass Worker invocation or D1 reads on a cold Worker cache. Its CDN hit ratio must be measured independently.


## Durable public-feed generation implementation

The Main runtime now includes `worker/migrations/20261231_public_feed_generation.sql`. It creates the singleton monotonic `blogger_public_feed_revision`. D1 triggers advance it transactionally for connected-blog ownership/role/name/URL changes, member privacy controls, native-post lifecycle/moderation, YouTube privacy/exclusion changes, author display/avatar changes and profile presentation lifecycle changes. Blogger ingestion/publication and YouTube bulk ingestion/deletion append generation updates to bounded Main-side D1 batches, avoiding a trigger write for every imported Blogger post or video. Native rows and YouTube visibility revocations retain transactional triggers so moderation and privacy changes cannot commit without their generation change; their additional D1 row-write cost is included in capacity measurement. No event payload, credential, post body or media is copied into a cache invalidation message.

The migration is wired into the documented `db:init` chain and exposed separately as `npm run db:migrate:public-feed-generation`. The migration test uses SQLite to exercise ownership/privacy, native-post and YouTube representation insert/update/delete, rollback-on-generation-failure, concurrent monotonic increments, and no-op metadata refresh behaviour. The capacity test invokes this regression suite.

**Important safety boundary:** a durable generation is necessary but not sufficient to cache mutable unified posts at a global CDN. The unified posts endpoint remains externally `no-store`, while its internal Worker cache is keyed by the durable generation and all representation-changing flags. The revision endpoint's short shared-edge cache window is a discovery optimization only; it must not be treated as immediate privacy revocation. Global shared caching of post bodies remains blocked until cross-POP invalidation or a rigorously safe revocation design is proven, and until actual CDN HITs are measured.


## Main public-read route policy inventory

The Main runtime's current public-read inventory is explicitly classified:

| Route | Policy | Reason |
|---|---|---|
| `/api/public/feed` | Shared edge + Worker cache with bounded freshness and stale fallback | Public, identity-independent Blogger discovery response |
| `/api/public/topics` | Shared edge + Worker cache, five-minute freshness | Public aggregate topic discovery |
| `/api/public/blogger-feed-revision` | Shared edge, thirty-second freshness, ETag | Small generation-discovery representation |
| `/api/public/posts` | Worker-local generation-keyed reuse; externally `no-store` | Mutable unified content and privacy-sensitive eligibility; no global CDN body cache until revocation is proven |
| `/api/public/videos` | `no-store` | Mutable inventory must reflect newly indexed video content |
| `/api/public/blogger-video` | `no-store` | Re-resolves current public ownership and opaque Blogger-native player state |

A regression test enumerates these six routes and requires both browser and Cloudflare shared-edge cache directives. It separately requires explicit `no-store` on mutable posts, video inventory and Blogger-native video resolution. This establishes policy coverage, not a claim that every route is cacheable or that measured hit rates have already reached the target.


## Measuring real shared-edge reuse

The 95% and 99% goals are measured from the CDN layer, not inferred from application cache counters. For eligible route requests, measure Cloudflare's edge `CF-Cache-Status` (HIT/MISS/EXPIRED/REVALIDATED/BYPASS/DYNAMIC) by route and time window. The measured hit ratio is `HIT / (HIT + MISS + EXPIRED + REVALIDATED)`; report bypass/dynamic separately rather than hiding them in the denominator. A response marked `x-testagram-cache: HIT` is a Worker Cache API hit and does **not** count as a shared-edge hit or Worker invocation bypass. Verify that edge HIT volume correlates with lower Worker invocations and D1 reads. Establish the initial 95% target only after cache warm-up over a representative 24-hour production-like traffic window, then test peak periods and multiple POPs.

