# Testagram scaling and cache policy

This document records the current cache hierarchy and how to measure capacity without confusing registered accounts with active traffic.

## Architecture invariants

- Blogger remains the canonical content and media store.
- Cloudflare Workers remains the API/edge runtime; D1 stores social metadata, relationships, and delivery state.
- GitHub Actions runs scheduled editorial and integration work.
- No VPS, separate production backend, or R2 media migration is introduced by this policy.
- Authenticated and user-specific API responses must remain private and must not enter a shared public cache.

## Cache hierarchy

| Data path | Browser policy | Cloudflare policy | Origin policy |
|---|---|---|---|
| Static frontend assets | Versioned Pages assets | Pages/CDN delivery | GitHub Pages build artifact |
| Public Blogger feed | 30-second browser freshness | 60-second CDN response cache; stale-while-revalidate; stale-if-error | 60-second successful Blogger fetch cache |
| Feed stale copy | Not a long-lived browser cache | Worker Cache API retains up to 1 hour | Used only while Blogger is slow or unavailable |
| Registered Blogger images | `no-store` | `no-store`; Cache API writes disabled | Blogger is the only binary origin; Worker streams validated bytes without retaining them |
| Registered Blogger video | `no-store` | `no-store` | Video bytes remain on Blogger; Worker forwards byte ranges without object storage |
| Reactions/reposts/polls | No shared cache | Private/no-store | One batched engagement request; two indexed D1 reads |
| Account, inbox, messages, notifications | No shared cache | Private/no-store | Authenticated D1 reads/writes |
| OAuth access tokens | Not exposed to browser | Per-Worker-isolate memory cache | Encrypted refresh token remains in D1 |

### Public feed behavior

The browser calls `/api/public/feed`, not Blogger directly. The Worker:

1. Normalizes and bounds the page parameters (up to 500 posts).
2. Checks the fresh Worker Cache API entry.
3. If only a stale entry exists, returns it immediately and refreshes Blogger in the background.
4. On a cold cache, fetches the public Blogger JSON feed with an 8-second timeout.
5. Caches successful feed responses and a one-hour stale copy.
6. Never caches upstream 4xx/5xx feed responses in the outgoing CDN subrequest cache.

A newly published post may take up to roughly one feed-cache freshness window to appear. If Blogger is unavailable, users can continue reading the stale copy rather than seeing an empty/error feed.

The Cache API is local to a Cloudflare data center. The additional outgoing fetch cache and Workers response caching are important because a local cache alone does not create a globally shared cache. Cache behavior must be confirmed from live response headers and production metrics.

### Media behavior

Registered image assets are streamed through the Testagram media route with `Cache-Control`, `CDN-Cache-Control`, and `Cloudflare-CDN-Cache-Control` all set to `no-store`; the route does not read or write the Cache API and does not set upstream cache TTLs. The Worker validates MIME type and redirects before streaming bytes from Blogger. Registered video playback also remains a streaming/redirect path to Blogger with byte-range behavior; neither path writes media binaries to R2, D1, or Cloudflare Cache API. Feed JSON and non-media discovery data retain their separate cache policy.

Images embedded in ordinary Blogger post HTML may still use Blogger's own image CDN URLs. The current registered-media proxy does not rewrite every arbitrary image URL in every historical post.

## Request and database efficiency

- The main feed requests up to 500 posts in one browser-to-API request.
- Feed engagement is fetched once for up to 100 post keys; reaction/repost counts and viewer state share one indexed D1 query, with one additional batched poll query.
- Large key lists are passed as one JSON parameter and expanded with SQLite `json_each(?)`, keeping each statement comfortably below D1's 100-bound-parameter ceiling.
- Reaction, poll-vote and federated-reply lookups have dedicated indexes.
- Blogger comment reconciliation is leased per post, cached for five minutes after success, and has a one-minute retry cooldown after failure. A per-owner edge budget caps refresh bursts.
- Notification polling is once per minute and only while the tab is visible. Message polling is every 15 seconds while visible.
- Authenticated rate-limit keys use a digest of the session cookie rather than grouping every mobile user behind the same carrier NAT IP. Anonymous and inbound federation traffic still use IP-based fallback where appropriate.

Cloudflare's built-in Worker rate limiter is approximate and local to each Cloudflare location. It is useful for fast abuse control, not strict global financial or quota enforcement. See the Cloudflare Rate Limiting documentation for the consistency model.

## Safe public-feed benchmark

The repository includes `tool/benchmark_public_feed.mjs`. It makes read-only requests to the public feed and reports latency percentiles, response size, cache status and throughput.

Example:

```bash
TESTAGRAM_API_BASE=https://api.flixnet.testagram.site \
TESTAGRAM_BENCHMARK_CONFIRM=YES \
BENCHMARK_REQUESTS=60 \
BENCHMARK_CONCURRENCY=10 \
BENCHMARK_MAX_RESULTS=500 \
node tool/benchmark_public_feed.mjs
```

Safety limits are built in:

- Explicit confirmation is required.
- Only the production API host or localhost is accepted.
- Maximum 500 benchmark requests.
- Maximum concurrency 20.
- Public GET requests only; no authentication, publishing, likes, follows, messages, or D1 writes.
- One warm-up request is sent before the measured batch.

This is a cache/read-path benchmark, not a full social-platform load test. Authenticated writes, federation delivery, Web Push and commerce need separate staging tests and realistic traffic models.

## Capacity measurement

Record these values over the same period:

1. **Active users:** daily active users and peak concurrent sessions from application analytics.
2. **Worker load:** Worker invocations, CPU time, subrequests, errors, 429s and p95 latency.
3. **D1 load:** rows read, rows written, storage, database size and query latency.
4. **Blogger load:** Blogger API calls, per-user quota, 429/5xx responses and public-feed origin requests.
5. **Media load:** Blogger-origin bytes, Worker streamed bytes, image/video request counts and origin errors; media cache-hit ratio is intentionally not a target because registered media responses are `no-store`.

Calculate observed per-active-user consumption:

```text
Worker requests per active user = Worker invocations / active users
D1 rows read per active user    = D1 rows read / active users
D1 rows written per active user = D1 rows written / active users
Media bytes per active user     = Blogger-origin bytes / active users
```

Then estimate the daily active-user ceiling from the tightest resource budget:

```text
DAU ceiling = min(
  Worker daily request allowance / Worker requests per active user,
  D1 daily row-read allowance / D1 rows read per active user,
  D1 daily row-write allowance / D1 rows written per active user
)
```

Use the actual limits displayed for the account and date being measured; provider quotas and plan terms can change. Static CDN traffic and cached feed reads should be measured separately from Worker invocations and D1 activity.

## What this does and does not promise

This architecture is designed to let a very large registered audience read the same popular content without generating a matching number of Blogger or D1 operations. It does not prove that millions of users can be simultaneously active on free quotas.

Millions of registered accounts, millions of monthly readers, millions of daily active users and millions of simultaneous active users are different capacity targets. The last two require measured dynamic-request, D1 and bandwidth budgets; if free quotas are exceeded, the platform must either reduce work further or move to paid capacity rather than silently fail.
