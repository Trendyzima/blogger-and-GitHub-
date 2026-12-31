# Fusion shared-cache architecture for 100K DAU

## Objective

Reduce repeat database work and duplicate computation by allowing viewers in the same Cloudflare edge location to reuse the same public aggregate response. Keep member-specific state, private content, authorization and ownership decisions outside shared cache.

## What this change does

The Main Worker /api/feed/engagement response is split conceptually into:

- Shared, public aggregate values: like/repost/comment/bookmark/quote/view counts, public community activity aggregates and poll totals/options.
- Per-viewer values: whether the signed-in viewer liked/reposted/voted and whether the viewer session is available.

Only the first group is stored in the Cloudflare Worker Cache API. The cache key is a SHA-256 fingerprint of the sorted canonical post-key list. It does not contain cookies, bearer tokens, account IDs or raw post keys. The viewer-specific overlay is calculated separately after the shared cache lookup.

The edge cache uses a 10-second fresh window and a 60-second stale fallback. Concurrent misses in the same isolate are coalesced with a single in-flight promise. A stale hit is returned immediately while a background refresh is scheduled.

The cache is local to a Cloudflare data centre. It is shared by requests reaching that cache location, not a globally coherent single cache. The TTL is the cross-location convergence bound.

## Important quota accounting

A Worker Cache API hit still invokes the Worker and consumes a Worker request. It reduces D1 reads, SQL execution, origin work and response latency; it does not count as a Worker-request bypass. Do not use cache-hit percentage as proof that the 100K Worker request budget is met.

Static Pages assets and direct verified Blogger-hosted media continue to be delivered outside the Main API Worker where the current deployment path allows. A true API Worker bypass requires a separately supported CDN/static origin or provider edge cache before the Worker route; do not claim this from Cache API use alone.

## Privacy and correctness

- Never cache authenticated or personalized response bodies.
- Never cache private posts, private-community content, private messages, credentials, OAuth-bearing URLs, or tokenized Blogger player URLs.
- The shared engagement cache stores aggregates only, never post bodies or media.
- Poll totals are shared; a viewer's own vote remains a separately authorized overlay. Existing poll visibility rules must be applied after the cache lookup.
- Public post content and feed membership are D1-authorized at cache fill. Canonical public feed pages may use the separate Workers Cache layer for 10 seconds, with a global Cache-Tag purge after Blogger sync, native publishing, source removal and profile privacy changes. Non-canonical pagination and D1-quota fallback snapshots remain no-store.
- Cache misses or cache failures fall back to the authoritative D1 aggregation path. Cache data is disposable and can be evicted without affecting correctness.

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
2. D1 rows read/day and query count per feed engagement request.
3. Cache hit, stale-hit and miss ratios by colo.
4. D1 aggregate refreshes per unique post-key set and per minute.
5. P50/P95/P99 API latency.
6. Public content freshness and privacy/deletion/moderation propagation.
7. Peak concurrent clients and 24-hour sustained load.

Do not certify 100,000 genuine DAU until the full application load test and independent Worker request budget both pass.
## Tiered Workers Cache for the unified public feed

The Main Wrangler configuration already enables Workers Cache for HTTP fetch invocations. The unified /api/public/posts route now opts only bounded canonical page shapes into that cache:

- Page sizes: 12, 30, 50 and 100.
- Canonical first-page and supported cursor offsets only, bounded to the first 1,513 results.
- Cloudflare-only freshness: 10 seconds; browser freshness remains zero.
- Every cacheable page carries Cache-Tag: blueski-public-feed-v1.
- Successful Blogger WebSub/manual/scheduled synchronization, native publishing, YouTube source changes and profile privacy changes purge that tag.
- D1 read-quota fallback snapshots and non-canonical pagination remain no-store.

Workers Cache is tiered across Cloudflare's lower and upper cache tiers and collapses simultaneous misses for the same cache key. A hit bypasses Main Worker code execution, but the HTTP request still counts against the Workers request allowance. Cache tags provide cross-location invalidation. The 10-second TTL is the bounded fallback if an invalidation call is unavailable.

The feed contains only posts the authoritative D1 query considers public. No personalized following feed, private posts, private community data, private messages or viewer-specific engagement state is placed in this shared response. Browser caching is disabled to avoid retaining public feed bodies after privacy changes; shared reuse happens at Cloudflare's edge.
