# 100,000 genuine daily active users: free-tier capacity gate

**Target:** at least 100,000 distinct, genuine human daily active users (DAU), with no platform-wide lockout when a single provider allowance is exhausted.

**Status:** target defined; not yet capacity-certified. A quota calculator is not a load test, and synthetic requests are not proof of 100,000 real DAU.

## Post-view write budget is a separate hard constraint

The public view endpoint is now statement-batched: one ownership/dedup INSERT..SELECT, then at most one D1 batch containing the aggregate upsert and response read. The former per-key query/write loop and per-request historical cleanup are removed. This lowers query/round-trip amplification; it does not reduce the number of legitimate D1 rows written for each accepted unique view.

The current exact deduplication model writes:
- one `post_view_dedup` row per newly accepted viewer/post/day;
- one `post_view_daily_counts` row update for that accepted view.

That is approximately two D1 row writes per unique accepted view, before other platform writes and maintenance. At a 100,000-row daily write ceiling, 50,000 unique accepted views/day is the theoretical maximum if no other writes existed. At a 70% operating budget, the corresponding ceiling is 35,000 unique accepted views/day before account, social, notification, federation and cleanup writes. Therefore, 100,000 DAU cannot be certified with unrestricted exact per-post view tracking on this budget. Do not silently sample or change view semantics. A separately approved sampling/aggregation policy or a measured alternative storage budget is required before raising this ceiling.

The platform must preserve authentication, publishing, ownership and core social writes when view analytics are throttled or degraded. View tracking is non-critical analytics and must never be allowed to consume the write headroom needed for core account and publishing operations.


## 1. Define the number honestly

Count one person once in a rolling UTC day when an authenticated account performs a meaningful, user-initiated action or has a real foreground session. Exclude health checks, bots, crawlers, background polling, retries, duplicated events and passive impressions. Use account-level deduplication and abuse signals; device/browser characteristics may contribute risk evidence but are not proof of a human. Do not block legitimate shared-device users solely because they share a device.

Keep these measurements separate:
- registered accounts;
- genuine DAU;
- peak concurrent active sessions;
- authenticated API requests/day;
- Worker invocations/day;
- D1 rows read and written/day;
- media bytes delivered/day;
- Blogger/Google API calls and sync backlog.

100,000 DAU does not mean 100,000 requests or 100,000 concurrent users.

## 2. The hard free-tier arithmetic

The current project resource-budget snapshot records Cloudflare Workers Free at 100,000 requests/day and D1 Free at 100,000 rows written/day and 5 million rows read/day. Verify current entitlements before every release; providers can change limits.

Workers Free allows 100,000 requests/day and 10 ms CPU per invocation. Requests served from the Worker's Cache API are still billed as Worker requests; Cloudflare's newer Workers Cache can serve a cache hit without executing Worker code, but those hits are still billed as Worker requests and therefore do not reduce the Free-plan daily request count. Only static asset requests served by the direct static-assets path are free and unlimited. A Cache Rule or CDN cache behind a Worker route also does not bypass the Worker: the Worker runs before the zone cache is checked. At 100,000 DAU, one Worker-routed request per active person already consumes the entire published daily Worker request allowance. If a person causes 12 API requests/day and every request reaches the Worker, that is 1.2 million Worker requests/day. No amount of D1 batching fixes the Worker request ceiling.

The governing equation is:

`worker_requests = DAU × API_requests_per_DAU × worker_routed_fraction`

To keep a 100,000-DAU / 12-request-per-person workload below a 70,000-request operating budget, at least 94.17% of those requests must avoid invoking the Worker. This is a required edge-bypass/cache measurement, not an assumed cache hit rate. A Cache API lookup performed inside a Worker still invokes that Worker and counts against the daily request ceiling. Static app assets must be served by the direct static-assets/CDN path; public feed snapshots need a separately verified non-Worker route if they are to reduce Worker invocations. The current `wrangler.toml` binds `api.blueski.top` as a Worker custom domain and enables Workers Cache; it does not define a separate public-feed origin or direct non-Worker API route. Therefore the required bypass fraction is currently unimplemented. The existing Worker cache can reduce CPU and backend work, but cannot be counted toward the 100,000-request daily allowance.

D1 writes have a separate constraint:

`D1_rows_written = DAU × rows_written_per_DAU + background_rows_written`

At 100,000 DAU, 0.7 written rows per person consumes 70,000 rows before background work. One row per person consumes the entire 100,000-row allowance. Posting, comments, reactions, follows, notification fan-out and maintenance can push the total higher. Batching reduces statements and round trips but does not make written rows free.

## Request-amplification work now in the integration branch

The latest implementation work adds three independent reductions:
- Web qualified-view events are coalesced for 250 ms and sent in batches of up to 20 post keys, after the existing two-second/25%-visible qualification rule.
- Android qualified-view events are queued for 350 ms and sent in batches of up to 20 keys; duplicate pending post keys share one future and one batch entry.
- Authenticated v2 feed-engagement requests verify the signed token in the Worker and fold account-existence validation into the personalized state query, removing the separate user-profile SELECT. Viewer-specific liked/reposted/voted state remains private and is never shared-cached.

These are code-path reductions, not measured production savings. A single isolated qualified view still requires one request. Batch-fill rate, requests/session and D1 row counts must be measured under realistic scroll and playback sessions. The Android change is in Flutter PR #333 and must pass its own CI before the Main repository updates its immutable Flutter source pin.

## 3. What the architecture must do

1. Serve the app shell, immutable bundles, fonts, thumbnails and other public static assets from the CDN/Pages asset path without invoking the API Worker.
2. Prove a public-feed edge path that serves cacheable, public-only snapshots without invoking the Worker on cache hits. It must have short TTLs and reliable invalidation for privacy changes, deletes, moderation and ownership changes. Never cache authenticated or personalized responses. Until this is proven, do not count Worker Cache API hits as Worker-request savings.
3. Keep per-member Blogger ownership. Public post content and creator media remain canonical in each creator's own Blogger blog; D1 stores compact indexes and references. Do not move media bytes into D1.
4. Remove no-op writes, batch related D1 writes, coalesce duplicate events, debounce repeated preference/reaction updates, use idempotency keys and defer optional background work.
5. After account creation, existing-account web/mobile sign-in, signed-token refresh, logout and rate-limit checks must issue zero D1 writes. Credential verification may perform bounded private reads. Keep new account creation, password reset/change, ownership changes, payments and private-access decisions fail-closed if D1 cannot durably commit them. Do not create a temporary VPS-owned identity.
6. Keep Instabox in its bounded approved role: temporary video staging and explicitly allowlisted, idempotent continuity commands. Do not turn it into an unrestricted database mirror, authentication authority or general-purpose API backend merely to make a quota chart look better.
7. When the D1 write allowance is exhausted, stop retries for that resource, preserve accepted journal commands, show honest pending states for deferrable operations, and replay/fail back only after D1 is proven writable.
8. Measure actual peak concurrency and p95/p99 latency separately from daily totals. DAU is not a concurrency test.

## 4. A concrete planning scenario (not a certification)

The included model uses a deliberately explicit scenario:
- 100,000 DAU;
- 12 logical API actions per DAU/day;
- 95% of those requests served on a verified path that does not invoke the Worker;
- 0.4 D1 rows written per DAU/day before background work;
- 25 D1 rows read per DAU/day;
- 70% of the published daily limits as the operating budget.

That scenario projects 60,000 Worker requests, 40,000 D1 rows written and 2.5 million D1 rows read, before background work. It fits the arithmetic only if the 95% Worker-bypass fraction is real and independently measured. Reducing bypass to 90% projects 120,000 Worker requests and fails the operating budget. Raising D1 writes to one row per DAU projects 100,000 rows and leaves no headroom.

This is not a statement that the current app achieves those request or write rates. Current dynamic authenticated routes still need measurement, and the public snapshot read path remains gated pending privacy/moderation invalidation evidence.

## Isolated staging soak runner

The guarded runner is tool/run_capacity_soak.mjs (npm run capacity:soak). It refuses the production Blueski/Testagram domains and requires an explicit staging-host allowlist, a full build SHA and BLUESKI_CAPACITY_CONFIRM_STAGING=YES.

Default workload: 5,000 distinct authenticated staging sessions, each backed by a unique pre-provisioned test-only session token, phase-spread over a six-minute request interval, for 86,400 seconds. This models active session concurrency without creating a 5,000-request startup burst. Each session performs one authenticated /api/me validation, then public GETs every six minutes; at the default 5,000 sessions this models approximately 1.2 million public reads per day. The report records request outcomes, latency percentiles, cf-cache-status, Worker Cache API hit markers, unique x-blueski-worker-execution-id values and upstream edge reuse. The latter is counted only when a response has cf-cache-status: HIT and reuses a prior Worker execution ID.

Example invocation (replace the host with an isolated, non-production staging Worker):

~~~sh
BLUESKI_CAPACITY_CONFIRM_STAGING=YES \
BLUESKI_CAPACITY_BASE_URL=https://<isolated-staging-host> \
BLUESKI_CAPACITY_ALLOWED_HOSTS=<isolated-staging-host> \
BLUESKI_CAPACITY_BUILD_SHA=<40-character-commit-sha> \
BLUESKI_CAPACITY_SESSION_TOKENS_JSON=./staging-session-tokens.json \
BLUESKI_CAPACITY_SESSIONS=5000 \
BLUESKI_CAPACITY_DURATION_SECONDS=86400 \
BLUESKI_CAPACITY_EXTERNAL_METRICS_JSON=./staging-metrics.json \
npm run capacity:soak
~~~

staging-session-tokens.json must be a JSON array of at least 5,000 unique opaque session tokens belonging only to disposable test accounts created in isolated staging; tokens are never copied into the report. staging-metrics.json must contain measured d1RowsRead, d1RowsWritten, mediaBytes and bloggerRequests from the isolated staging environment's authoritative analytics. If those counters are absent, the generated report is intentionally incomplete and the evidence validator will reject certification. Never use a production hostname or production D1 database for this workload.

## 5. Release gates for the 100K target

Do not mark the target achieved until all of the following are evidenced on an isolated preview/staging environment:

- A 100,000-virtual-user workload model with realistic session lengths, feed browsing, video starts, auth refreshes, follows, reactions, comments, publishing, Blogger sync and notification reads. Virtual users are load-test actors, not evidence of genuine human DAU.
- At least 5,000 peak concurrent sessions as an initial engineering test point, then revise this from observed usage rather than assuming DAU equals concurrency.
- Worker invocations, D1 reads/writes, cache bypass/hit rates, CPU time, response sizes, media egress, Blogger API calls and journal occupancy measured independently.
- Cross-check Worker invocation counts with Cloudflare analytics and the per-execution `x-blueski-worker-execution-id` diagnostic. Repeated IDs across independent requests may indicate an upstream edge response reuse; a Worker Cache API hit still executes the Worker wrapper and receives a fresh ID. Validate this behavior on isolated staging before using it for certification.
- A sustained 24-hour test and burst tests at peak concurrency; p95/p99 latency, error rate and queue age recorded.
- Fault injection for D1 write exhaustion, D1 read exhaustion, VPS pause/unavailability, journal full, replay interruption, duplicated webhook delivery and recovery/failback.
- Existing-account web and Android login, refresh, logout and account bootstrap verified during D1 write exhaustion.
- New registration and security-critical mutations never report success until D1 confirms durable commit.
- Privacy, moderation, ownership and deletion invalidation verified before any public snapshot cache is enabled.
- No production account data is used or mutated by the test.

## 6. Current blocker and honest conclusion

The current single-Worker Free deployment cannot be certified for 100,000 DAU merely by optimizing D1. At realistic interactive usage, the 100,000 Worker-request/day ceiling is likely to be reached first unless a very high proportion of public traffic is served without invoking the Worker. That bypass path has to be implemented and measured. The bounded Instabox continuity service is not an approved replacement for all authenticated API traffic.

If the measured workload cannot remain inside the Free-tier ceilings with required headroom, then the stated combination—100,000 genuine DAU, full interactive features, and no paid/expanded runtime—is not technically supportable under the present provider limits. The correct response is to report the measured gap, not silently drop requests, create fake DAU, or claim that free-tier capacity is unlimited.
