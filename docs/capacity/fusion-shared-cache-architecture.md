# Fusion shared-cache architecture for 100K DAU

## Objective

Reduce repeat database work and duplicate computation by allowing viewers in the same Cloudflare edge location to reuse the same public aggregate response. Keep member-specific state, private content, authorization and ownership decisions outside shared cache.

## 15,000-user shared representation target

A popular, eligible public representation is designed to be reusable by at least 15,000 distinct users under one canonical public cache identity. The phrase “15,000 distinct users” describes the intended reuse scope, not a per-key hard limit and not a measured production result. One key is derived only from the canonical route, representation/schema version, normalized bounded query and public generation/feature inputs that actually shape the response. Never vary it by viewer ID, cookie, Authorization, session, relationship, private membership or viewer-specific engagement state.

A 15,000-viewer synthetic contract test proves only that distinct synthetic viewer identities do not create distinct public cache keys. It does not prove 15,000 real consumers, regional edge distribution, cache residency, CDN HIT ratio, throughput, or production capacity. Those require a staged load test and edge telemetry.

## What this change does

The Main Worker /api/feed/engagement response is split conceptually into:

- Shared, public aggregate values: like/repost/comment/bookmark/quote/view counts, public community activity aggregates and poll totals/options.
- Per-viewer values: whether the signed-in viewer liked/reposted/voted and whether the viewer session is available.

Only the first group is stored in the Cloudflare Worker Cache API. The cache key is a SHA-256 fingerprint of the sorted canonical post-key list. It does not contain cookies, bearer tokens, account IDs or raw post keys. The viewer-specific overlay is calculated separately after the shared cache lookup.

The edge cache uses a 10-second fresh window and a 60-second stale fallback. Concurrent misses in the same isolate are coalesced with a single in-flight promise. A stale hit is returned immediately while a background refresh is scheduled.

The cache is local to a Cloudflare data centre. It is shared by requests reaching that cache location, not a globally coherent single cache. The TTL is the cross-location convergence bound.

## Important quota accounting

A Worker Cache API hit still invokes the Worker and consumes a Worker request. It reduces D1 reads, SQL execution, origin work and response latency; it does not count as a Worker-request bypass. Do not use cache-hit percentage as proof that the 100K Worker request budget is met. Every request still invokes the Worker on the current Worker Cache API path.

Static Pages assets and direct verified Blogger-hosted media continue to be delivered outside the Main API Worker where the current deployment path allows. A true API Worker bypass requires a separately supported CDN/static origin or provider edge cache before the Worker route; do not claim this from Cache API use alone.

## Privacy and correctness

- Never cache authenticated or personalized response bodies.
- Never cache private posts, private-community content, private messages, credentials, OAuth-bearing URLs, or tokenized Blogger player URLs.
- The shared engagement cache stores aggregates only, never post bodies or media.
- Poll totals are shared; a viewer's own vote remains a separately authorized overlay. Existing poll visibility rules must be applied after the cache lookup.
- Mutable public post bodies and feed membership remain externally `no-store`. Do not rely on local Worker Cache API deletion, Cache-Tag headers, or an optional purge call as proof of global revocation. Do not serve a VPS snapshot when current D1 privacy/ownership state cannot be revalidated. D1 read-quota exhaustion therefore fails closed for the mutable feed until a generation-validated fallback is available.
- Cache misses or cache failures fall back to the authoritative D1 aggregation path. Cache data is disposable and can be evicted without affecting correctness.

## Per-request D1 read elimination

The `/api/feed/engagement` handler must take public view totals from the same shared aggregate payload as reactions, reposts, comments, bookmarks, quotes, community activity and polls. It must not issue a second `post_view_daily_counts` query after the cache lookup. That duplicate query previously ran on every request, including fresh and stale Worker Cache API hits, even though the refresh query already populated `CachedFeedEngagementCounts.views`.

The handler now reuses `cached.data.views`. This removes one D1 query operation per engagement request and removes the corresponding row reads on warm hits. On a cold miss, the refresh still performs the authoritative aggregate query once; the handler no longer repeats it. The personalised liked/reposted/voted overlay remains separate and authorized. This is a D1 read/query reduction, not a Worker-request bypass.

Regression coverage asserts that the engagement route reads views from the shared payload and contains no second view-count SELECT. Track this independently from Worker Cache API hit rate and from any future CDN bypass measurement.

## Viewer-state query consolidation

For v2 signed stateless access/web tokens, the engagement handler now verifies the HMAC claims in the Worker and extracts the subject without first loading the full user row. The subsequent personalized overlay query includes a `viewer` CTE that confirms the account still exists and reads liked/reposted/voted state in one D1 query. This removes the previous separate `current()` user-profile lookup for every v2-authenticated engagement request. Legacy session formats retain the previous fallback lookup.

The shared public aggregate remains viewer-independent. The viewer CTE and personalized state query are executed per authenticated request and are not placed in shared cache. This optimization removes one D1 read query per v2 engagement request; it does not remove the personalized state query or Worker invocation.

## Qualified view request coalescing

The web feed still requires two seconds of at least 25% visibility before counting a qualified view. Once qualified, view keys are accumulated for 250 ms and submitted in batches of at most 20 per request. Successful batches set per-account/day session markers; failures clear the in-memory sent marker so a later visibility event can retry. Hidden-tab and effect cleanup flush pending work with keepalive where supported. This preserves the qualification threshold while reducing Worker requests when several posts qualify close together.

The server independently caps each batch at 20 and daily-deduplicates viewer/post pairs. The batch size is bounded; it is not a reason to relax per-view qualification or deduplication. Measure request reduction from real browser sessions, not from the code shape alone.

## Write amplification reduction

Public aggregate invalidation previously incremented D1 version rows on likes, reposts, replies, comments and poll changes. The new 10-second TTL makes those per-mutation version writes unnecessary. Aggregate counters are intentionally eventually consistent within that short window. The authoritative mutation itself remains durable and is not delayed by cache refresh.

## Fusion repository responsibilities

- Main: production cache lookup, safe response composition, per-viewer authorization and invalidation semantics.
- testagram-api: versioned shared-cache key, freshness, privacy and response-shape contract.
- cdn-: compatibility tests for public cache headers, isolation and range/privacy boundaries; it is not a production media cache runtime.
- actions-rank: offline contract validation and load-test accounting; GitHub Actions is not a live per-request cache invalidation bus.
- the-algorithm: deterministic ranking over authorized candidate IDs; no private viewer data in shared cache.
- federation and federated-content: public-only protocol metadata may be cached under protocol rules; inboxes, private activity and authorization remain uncached.
- Flutter: bounded local feed reuse and conditional refresh; never share one account's private local cache with another account.
- Instabox: no general shared feed cache and no permanent media origin. Its existing role remains bounded video discovery/staging and explicitly allowlisted continuity operations.
- Testagram-data-centre: supporting/legacy contract checks only; not a second cache authority or runtime.

The Fusion mesh remains a metadata-only repository conformance mechanism. It can verify that repositories pin the same contract version and record receipts; it must not be used as a live per-user event bus.

## Acceptance measurements

Report separately:

1. Worker invocations/day (cache hits still count).
   - Cross-check with Cloudflare analytics and `x-blueski-worker-execution-id`: the Worker response wrapper creates a fresh ID per execution. A repeated ID across requests may indicate an upstream edge response reuse; an internal Worker Cache API hit still executes the wrapper and gets a fresh ID.
2. D1 rows read/day and query count per feed engagement request.
3. Cache hit, stale-hit and miss ratios by colo.
4. D1 aggregate refreshes per unique post-key set and per minute.
5. P50/P95/P99 API latency.
6. Public content freshness and privacy/deletion/moderation propagation.
7. Peak concurrent clients and 24-hour sustained load.

Do not certify 100,000 genuine DAU until the full application load test and independent Worker request budget both pass.

## Mutable public feed cache remains disabled

The `/api/public/posts` response contains mutable post bodies and author presentation fields. It remains `Cache-Control: no-store` and `Cloudflare-CDN-Cache-Control: no-store` for every page shape. No Cache-Tag or local Worker Cache API deletion is treated as global revocation proof.

The VPS public-feed snapshot path is not wired into the Main Worker. If D1 read capacity is exhausted and current privacy, ownership and moderation state cannot be checked, the route returns an explicit unavailable response rather than serving an older snapshot. A future fallback must carry and validate a durable generation or equivalent revocation proof before it can be served.

The new cross-viewer aggregate cache stores only short-lived engagement totals and excludes viewer-specific liked/reposted/voted state, which is read separately under the viewer's session boundary. The legacy `/api/public/feed` Worker-local response cache remains internal and its responses are externally no-store. Worker Cache API hits reduce D1 work but still invoke the Worker and count as Worker requests. No 100K capacity credit is assigned to those hits.
