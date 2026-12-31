# Blueski Cloudflare resource budget and media ownership

**Status:** Required production architecture boundary for the ten-repository Blueski platform.

## 1. Data placement

### Public creator media

- Every member publishes through their own connected Blogger blog.
- Blogger is the canonical binary origin for public creator photos and supported Blogger-native video.
- Main verifies the exact connected blog, owner, Blogger post, media host, MIME and media reference before accepting an asset.
- D1 stores only the asset reference and lifecycle metadata: owner ID, blog ID, Blogger post ID, URL, MIME type, byte count, dimensions, duration, fingerprints, verification state and timestamps.
- The `media_assets.storage_provider` constraint is `blogger`. The table has no BLOB column.
- Video playback redirects to the verified Blogger origin. The Worker does not proxy or persist video bytes.
- A Blogger video draft is not considered uploaded until the creator uploads it through Blogger's supported editor and Main verifies the resulting Blogger reference.

### Private data

Public Blogger URLs must never be used for private messages, private communities or identity evidence. Those use separate private authorization and storage contracts. This is a privacy boundary, not a fallback for public creator media.

### Cloudflare state

- Production D1 (`blueski-core`) is the structured metadata and platform-state database.
- Preview D1 (`blueski-preview`) is isolated from production.
- The production Worker configuration must not acquire R2 buckets, KV namespaces, Durable Object storage, Queues or Workflows merely to hold public media or mirror Blogger.
- Worker Cache API use is for short-lived public response caching, never a durable media origin. Media delivery remains a redirect to the verified Blogger host.
- No new Cloudflare storage product is provisioned by the GitHub event automation.

## 2. GitHub event automation boundary

GitHub Actions is the repository control plane, not the live user-event bus.

- Repository pushes call the reusable ten-node workflow hosted in Main with only producer ID, immutable commit SHA and contract version. Actions Rank supplies the pinned event verifier and offline evaluation; it remains contract-only and does not host duplicate runtime workflows.
- The central workflow validates the canonical event schema and checks all ten registered nodes with read-only permissions.
- Documentation-only pushes are ignored and superseded runs for the same repository are cancelled to avoid stale-run backlogs.
- No member IDs, email addresses, OAuth grants, post bodies, media URLs, file bytes, tokens or behavior histories are included in the event envelope.
- Likes, views, follows, comments, posts, notifications, commerce callbacks and federation deliveries must not each create a GitHub Actions run.
- Do not add a Cloudflare Queue solely to relay GitHub events. The current control-plane volume does not justify a paid or persistent queue dependency.

## 3. Bounded metadata retention

The daily maintenance window removes only disposable lifecycle metadata. Each cleanup query is indexed and capped at 250 rows per table per daily run, so a large historical backlog drains gradually instead of causing a sudden D1 write spike:

| Record | Retention rule | Protected records |
|---|---|---|
| Failed Blogger upload jobs | 90 days after last update, only when no Blogger post ID, Gmail message ID or media-asset ID exists | Uploads with any provider-side reference, uploading, unknown, verifying and verified jobs |
| Permanent/blocked federated import jobs | 90 days after last update, only when no provider upload-job ID, asset ID or media URL exists | Any import with a provider-side reference, queued, retryable and verified jobs |
| Removed Blogger post-to-media links | 180 days after removal | Active links and all verified Blogger media assets |
| VPS video candidates | Existing four-hour expiry | Verified Blogger post/media origin remains external |
| Expired OAuth transactions and auth codes | Existing expiry timestamp | Active sessions and account records |
| Rate-limit buckets | Existing 48-hour window | Current rate-limit enforcement |

Verified `media_assets` rows are not part of this retention sweep. Any upload/import record with a provider-side ID or URL is retained for reconciliation. Removing a stale post-to-media relationship does not delete the creator's Blogger asset. User/account deletion continues to follow the existing ownership foreign keys and privacy lifecycle.

The retention indexes are included in the canonical schema and in `20261226_bounded_metadata_retention.sql`. Existing D1 databases apply them only through the dedicated `apply_bounded_metadata_retention` approval input in the manual deployment workflow, after read-only preflight. The migration is additive; it does not rewrite, migrate or delete existing member accounts or media.

## 4. Cost and traffic controls

Cloudflare's published limits and prices can change. Do not assume any free tier is permanent.

- Keep Worker admission limiters and D1 fallback rate limits enabled.
- Keep scheduled maintenance bounded; do not add per-minute table scans.
- Use existing indexes for cleanup predicates.
- Cache public feed responses briefly and serve stale responses where policy allows; do not cache authenticated or private responses.
- Keep webhook payloads small and metadata-only.
- Keep event fan-out at repository-change granularity, with one cancellable run per repository rather than one run per member action.
- Do not create a Queue, R2 bucket, KV namespace or extra D1 database without a measured requirement, a retention plan and a cost ceiling.
- Review D1 rows read/written/storage, Worker requests/CPU, cache hit rate, Blogger API quota and GitHub Actions minutes before raising concurrency.

If a future high-volume runtime queue becomes necessary, it must be separately costed, hold only compact metadata references, have bounded retention and retry counts, and expose a dead-letter/reconciliation path. It must not contain media bytes.

## 5. Provider quota and background-work bounds

The Main Worker already keeps scheduled provider work bounded rather than turning each feed request into an upstream Blogger call:

- Public Blogger discovery selects at most 12 due blogs per five-minute scheduled run, with at most four blogs per creator, leases and retry backoff. Private blogs are excluded from public indexing.
- Connected YouTube synchronization selects at most two accounts per run, checks at most three discovery pages, and normally revisits an account no more than hourly. YouTube metadata has a 30-day retention rule.
- Federated Blogger media imports dispatch at most two jobs per scheduled batch.
- Web Push processing claims at most 25 jobs, creates deliveries for at most 20 subscriptions per user, and processes at most 60 due deliveries per run.
- Blogger OAuth tokens and in-flight public-feed refreshes are cached in Worker memory; public response caching is short-lived and does not create a durable media copy.
- GitHub Actions receives repository/contract events only. It is not called for member views, likes, posts, follows, comments, DMs or notification deliveries.

These limits protect Blogger/Google API quotas, D1 row reads/writes and GitHub Actions minutes. Raise them only after observing actual provider quotas, D1 usage and queue age; do not increase them merely because user traffic rises.

## 6. Cross-repository Cloudflare inventory

The ten-repository audit found these additional Cloudflare configurations. They are not interchangeable with the Main production data plane:

- Main `wrangler.toml`: the only authoritative Blueski product Worker configuration; two D1 bindings (production and isolated preview), rate-limit namespaces and short-lived response cache. No R2, KV, Durable Object, Queue or Workflow storage binding.
- Main `wrangler.blueski.toml`: optional staging Worker configuration with no D1 or object-storage binding. It is not used by the standard production deployment workflow.
- `cdn-/cloudflare/wrangler.toml`: explicitly archived legacy gateway fixture; do not deploy or attach its old `testagram.site` routes.
- `Testagram-data-centre-/cloudflare/media-worker`: legacy R2 Worker fixture documented as not deployed and not a public media delivery path. Its R2 binding must not be mistaken for the Blogger public-media origin.
- `Testagram-backend-/cloudflare/email-bounce-worker`: separate legacy inbound-email subsystem using one Durable Object SQLite record per bounce. It stores at most a 1 MiB raw DSN while retrying for up to 14 days; accepted deliveries delete the raw bytes, while dead-letter records retain their raw DSN until the 30-day tombstone cleanup. Storage therefore depends on bounce volume and is not part of the new Blueski media pipeline. It is not a media store and is not part of the new Blueski public-media pipeline; do not add it to Blueski production without a separate service/cost review.

The new Blueski deployment must not automatically deploy or attach any of these supporting/legacy Workers. Retain their source until their responsibilities are reconciled; do not delete or migrate their existing data as part of this greenfield build.

## 7. Current published Cloudflare free-tier guardrails

These figures are a snapshot of Cloudflare's published documentation as checked on 26 December 2026, not a promise that pricing or entitlements will remain unchanged:

- D1 Workers Free: 5 million rows read/day, 100,000 rows written/day, 5 GB total account storage, up to 10 databases, and 500 MB maximum per database.
- D1 storage includes tables and indexes. Indexes reduce scans but add storage and writes, so the three new retention indexes are partial indexes over terminal/removed metadata only.
- When D1 daily row-read or row-write limits are exceeded, queries can fail until the daily reset; the application must degrade safely rather than retry in a hot loop.
- Workers Free Queues: 10,000 operations/day and 24-hour message retention. A message can consume a write, a read and a delete operation; retries add further work. We deliberately do not provision a Queue for this repository-control workload.
- Only two D1 databases are configured in Main: production `blueski-core` and isolated `blueski-preview`. No third D1 database is part of this design.

Official references: [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Queues limits](https://developers.cloudflare.com/queues/platform/limits/) and [Queues pricing](https://developers.cloudflare.com/workers/platform/pricing/).

## 8. Acceptance checks

A release must demonstrate:

1. Public image/video bytes are stored by the member's own Blogger account, not D1 or Cloudflare object storage.
2. D1 media records contain provider references and metadata only.
3. No production R2/KV/DO/Queue/Workflow binding is introduced without an explicit architecture review.
4. Preview data bindings remain separate from production.
5. The daily retention sweep deletes only old terminal metadata and preserves verified assets.
6. GitHub push automation runs with read-only permissions and no application data in its event envelope.
7. Live traffic remains on Main/Cloudflare; GitHub Actions is never a dependency for serving a user request.


## 9. Federation provider-independence target (new decision)

For the Blueski Fediverse, Cloudflare is a supporting edge provider, not the target federation runtime or durable state authority. The federation core owns ActivityPub semantics, identity/authorization, durable outbox behavior, idempotency, retry policy and remote delivery. GitHub owns repository webhooks, cross-repository CI, contract checks and batched operational automation. Blueski internal webhooks use the signed, metadata-only versioned contract in the federation repository; they are not GitHub Actions runs and do not replace standard ActivityPub requests to remote instances.

**Current deployment is not yet at this target:** Main still runs on Cloudflare Workers and stores platform/federation metadata and delivery jobs in Cloudflare D1. D1 and the Worker are transitional hosting adapters until an independent origin and durable storage provider are selected, provisioned and verified. The existing temporary video-ingestion VPS is not an approved replacement origin or general-purpose backend. GitHub Actions is not an always-on server and must not be put on the live inbox/delivery path.

Target Cloudflare use is optional DNS, WAF/admission protection, short-lived public metadata cache and optional wake-up acceleration. Queue/cache/rate-limit exhaustion must not lose events or prevent the independent origin from processing the durable outbox. No per-member action may trigger a GitHub workflow. Production certification requires a direct-origin test with Cloudflare Worker proxy/cache/queue features disabled.

## 10. Capacity governor and exhaustion prevention

The platform must treat every free-tier allowance as a finite, shared budget. Per-user rate limits alone are not a global provider quota meter, and estimated application counters must never be represented as authoritative provider usage. The current Worker does not have a verified live provider-quota telemetry feed; until one is wired and independently validated, the exact provider hard-limit response is the only authoritative D1 exhaustion trigger. The VPS lifecycle policy can assess fresh exact evidence, but this is not proof that proactive account-wide quota telemetry is deployed.

### Admission and load-shedding states

Use the resource-specific lifecycle states already defined by the Backend quota policy. Thresholds are policy inputs, not claims about provider entitlements:

| State | Threshold/evidence | Admission behaviour |
|---|---|---|
| Primary | Fresh exact usage below 70% of the configured budget | Normal bounded traffic and scheduled work |
| Degraded | At/above 70% | Stop increasing concurrency; defer optional discovery, refresh and backfill; prefer cache hits and coalesce duplicate work |
| Critical degraded | At/above 90% | Pause nonessential background D1 work, reduce batch sizes to the minimum, lengthen refresh intervals and reject abusive/high-cost requests early |
| Takeover | Exact provider hard-limit signal for the named resource | Disable retries for that exhausted resource; activate only its explicitly approved continuity path |
| Recovering | A new provider window is proven, primary probes are healthy and replay/reconciliation is complete | Gradually restore primary traffic; keep other resource states unchanged |

Do not infer a quota reset from the clock alone. Do not let a read-limit event activate write continuity or vice versa. Unknown, stale, estimated or generic error evidence cannot trigger takeover. Apply exponential backoff with jitter to transient provider failures; a quota hard-limit response is not a transient error and must not be retried in a hot loop.

### Resource-specific protection

- All 60-second request-admission scopes use the already configured API, Blogger or federation edge rate-limit binding. This avoids a D1 `rate_limits` write for every normal short-window API request. Only longer-window controls retain the D1-backed counter while D1 is writable; on exact D1 write exhaustion they fall back to a bounded isolate-local abuse guard. The isolate-local fallback is explicitly best-effort and is not represented as a globally consistent limiter.

- **D1 rows read:** keep indexed predicates, bounded pages, avoid duplicate count queries where the product contract allows, coalesce identical public requests, and cache only public feed snapshots/responses. The Main Worker now writes eligible public `/api/public/posts` pages to the separate VPS snapshot store. Snapshot reads are deliberately **opt-in and disabled by default** (`D1_PUBLIC_SNAPSHOT_READ_ENABLED` must be exactly `true`): a five-minute stale snapshot could otherwise expose a post after its owner switches private, deletes it or moderation removes it, because the current snapshot record does not yet carry a verified revocation index. Do not enable this flag until targeted privacy/post/moderation invalidation is implemented and tested, alongside live signed write/read round-trip, quota-triggered fallback, expiry, eviction and restart tests. The snapshot contract is public-only, schema-validated, digest-checked, capped at 100 entries per page and 256 KiB per payload, with a five-minute maximum TTL and bounded store. Never cache authenticated, personalized, private-community, moderation, payment or identity results.
- **D1 rows written:** batch metadata updates where safe, avoid no-op writes, debounce repeated preference/reaction updates, and stop optional background writes first. During exact exhaustion, only the allowlisted idempotent `reaction.set.v1` journal operation may be accepted by the VPS. Authentication, ownership, payments, private membership, moderation decisions and every other write remain on the primary and fail closed when unavailable.
- **Worker requests/CPU:** keep per-user/IP admission limits, request-body and response-size bounds, pagination ceilings, and scheduled batch ceilings. Coalesce duplicate refreshes; never let a client poll trigger an upstream Blogger/Google refresh on every request.
- **Blogger/Google APIs:** retain due-work selection, per-account concurrency and retry backoff. Use conditional/changed-since refresh where supported, avoid re-fetching unchanged pages, and stop optional discovery before interactive publishing/ownership checks. Each user continues to publish through their own Blogger blog.
- **VPS disk and memory:** retain the video-ingest spool byte/file caps and four-hour expiry. Keep journal commands capped at 1,000, the journal state file capped at 1 MiB, nonce retention bounded, and never evict pending accepted commands to make room. Reject new continuity writes safely when the journal is full. Keep the journal, gateway, video worker and tunnel in separate non-root containers with read-only roots, dropped capabilities, PID/memory/CPU limits and bounded logs.
- **GitHub Actions:** repository/contract events only; cancel superseded runs and never dispatch a workflow per user action.
- **Storage:** Blogger owns public creator binaries; D1 holds metadata only. Do not move public media into D1 or turn the VPS into a permanent media origin or unrestricted database mirror.

### Operator budget and safe degradation

Keep a per-resource dashboard/ledger of *measured* provider usage, observation time, quota window, configured limit source and freshness. Store aggregate counters only; never include member identifiers, tokens, post bodies or media URLs in quota telemetry. A stale sample becomes `unknown`, not `primary`. Alert on 70%, 90%, sustained queue age, journal occupancy, disk headroom and repeated provider errors. At the critical threshold, shed optional work before the provider rejects requests.

The current implementation has exact D1 read/write classification, resource-specific persisted takeover state, a bounded reaction journal, a separate public-only snapshot write/read path and a VPS Compose resource envelope. It does not yet have authoritative live account-wide quota counters, production alert delivery or verified live end-to-end VPS continuity evidence. Those remain explicit implementation gaps; do not fabricate usage percentages or claim the free tiers are guaranteed to remain free.


### Full-capacity disposal and Blogger offload rules

Capacity pressure must be handled by data class, never by deleting whichever file happens to be oldest:

| Data class | When its bounded area fills | Permitted action | Forbidden action |
|---|---|---|---|
| Public feed snapshots (bounded VPS cache) | Snapshot byte/entry budget reached | Expire TTL first, then evict least-recently-used/oldest disposable snapshot atomically; reject the new snapshot if the remaining capacity is pinned by valid entries | Evict journal commands, alter D1, or persist snapshots in Blogger |
| Video ingest staging | Spool byte/file cap reached | First reclaim expired temporary files; then remove only already acknowledged/committed staging copies; if still full, reject new ingest with retryable capacity response | Delete unacknowledged uploads, source Blogger media, or creator originals |
| D1 continuity journal | Command/state cap reached | Prune expired nonces and terminal command metadata under retention policy; reject new commands with 507 if pending/leased essential commands occupy the cap | Evict pending/leased accepted commands or reset sequence/idempotency state |
| Worker ephemeral cache | Memory/TTL limit reached | Drop cache entries and recompute from the authoritative source when available | Treat cache as durable data or return stale private/personalized records |
| Creator content and Blogger originals | Creator storage/API allowance reached | Stop new optional uploads, explain the limit, and allow creator to retry or manage their own Blogger storage | Delete, rewrite, move or publish content to a different member's blog |

**Blogger offload is for creator-owned content, not platform infrastructure.** When a creator submits a video, image or post and has authorized Blogger publishing, Blueski should stream/upload it directly to that creator's own connected Blogger blog, verify Blogger's successful response and resulting canonical media/post reference, persist only the metadata needed for feed indexing, and then reclaim the VPS staging copy. Do not wait for the VPS to become full before doing this. A failed or ambiguous Blogger upload must retain its staging item until the result is reconciled; never delete an unacknowledged item.

Do not inject VPS feed snapshots, quota counters, journal files, user reactions, session data, or internal platform state into Blogger. Blogger is not a cache bucket or shared platform database. Never use the platform's central Blogger blog as a substitute for a member's own blog. The Blogger handoff must preserve each creator's ownership, authorization, blog ID and original media identity.

**Snapshot cache eviction must be isolated from essential state.** Implement snapshots in a separate bounded store/file from the D1 reaction journal. The implemented VPS snapshot store uses atomic replacement, a 32-entry cap, a 7 MiB aggregate payload budget, a 256 KiB per-snapshot limit, a five-minute maximum TTL, strict versioned public-feed schema validation and SHA-256 digest verification. Eviction can remove only expired or least-recently-used snapshots. If a valid snapshot cannot fit without touching essential data, reject the new snapshot and keep the existing journal and state untouched. The Worker read-fallback code is present but is disabled by default until a revocation index can invalidate snapshots affected by account privacy changes, post deletion and moderation. It must not be enabled or certified as production continuity until that mechanism and signed live write/read, quota-triggered fallback, expiry, eviction and restart/failure-injection tests pass.


The VPS snapshot store must evict only expired or least-recently-used snapshots; it must never evict essential journal or creator state.


## 11. Automatic team-owned InstaBox wake signalling

An exact D1 daily row-read or row-write hard-limit classification must trigger an automatic, metadata-only wake event from Main to the Backend repository. This signal is independent of the VPS tunnel: a sleeping or paused VPS cannot be expected to receive the request that wakes it.

- Main dispatches the fixed GitHub repository event `blueski-vps-wake` to `Trendyzima/Testagram-backend-` using a narrowly scoped `BLUESKI_ACTIONS_WEBHOOK_TOKEN` Worker secret. The credential must be a fine-grained token restricted to that one repository and the minimum permission required for repository dispatch. Never log or return the token.
- The payload contains only a bounded request ID, UTC request timestamp, one of the two exact D1 resource names, and a fixed source label. It never includes member IDs, post keys, OAuth data, content, media URLs, or journal payloads.
- Main coalesces same-resource dispatches for one minute per Worker isolate and uses a strict five-second timeout, manual redirect rejection and fixed destination. Failed dispatches are logged as operational failures, not reported as successful wake requests.
- Backend listens for the exact repository-dispatch event, validates the request ID, timestamp and resource allowlist, then runs the existing machine lifecycle workflow. The workflow checks current readiness and provisions only the approved stack when required; it must not stop, restart, prune or modify unrelated VPS workloads.
- The existing five-minute D1 wake-queue poll remains as a fallback for queue-backed ingestion wake requests. Dispatch-triggered wake events do not depend on a D1 acknowledgement row, because D1 row-write exhaustion can make that acknowledgement impossible.
- A wake workflow success is not itself proof of D1 continuity. It must verify machine state, journal readiness, gateway readiness and the existing private tunnel route before declaring the service ready. D1 read fallback and journal replay remain separately gated by their own verification.
- GitHub Actions is used only for rare, exact provider hard-limit lifecycle events, not per-member traffic or ordinary likes/views/posts. The repository event is a wake-up control signal, not an application data queue.
- A `d1.rows_read` wake brings up the approved bounded stack but does not by itself make public feeds available. The public-only snapshot store and Worker read-fallback code are implemented, but read serving is disabled by default. It must remain disabled until snapshot invalidation is tied to account privacy changes, post deletion and moderation events. Only after that gate is deliberately enabled may a cache hit serve an exact eligible page when the VPS journal endpoint is reachable and the snapshot remains within its TTL. If the VPS is still waking, the snapshot misses, credentials are incomplete or the snapshot is invalid, the Worker returns a controlled HTTP 503. Live end-to-end verification remains outstanding. A `d1.rows_written` wake prepares the journal path, but accepted reaction continuity additionally requires the complete Worker journal secret set and successful durable journal acceptance.

**Deployment prerequisites and credential ownership:**

- Add `BLUESKI_ACTIONS_WEBHOOK_TOKEN` as a GitHub Actions secret in the Main repository. It must be a fine-grained token scoped only to `Trendyzima/Testagram-backend-` with the minimum repository-dispatch permission (Contents: write). The same named secret is staged as a Main Worker secret by the existing secret-preparation workflow; use the explicit `sync_worker_secrets` deployment input to synchronize missing Worker secrets. Existing Worker secrets are preserved and never overwritten.
- Configure only the D1 journal URL and dedicated Cloudflare Access service-token pair in Main and Backend. The Worker sends timestamped, nonce-bearing requests with Access service-token headers; Backend validates the token pair and consumes the nonce before accepting commands. No D1 journal HMAC key is required or staged. Partial Access configuration fails closed.
- The Backend wake workflow requires the existing video-ingest HMAC key, Cloudflare Tunnel token and video-ingest Access service-token pair, plus the D1 journal HMAC key. It prepares a separate owner-bound persistent journal directory and never reuses the video spool for journal state.
- The Backend image-release workflow builds all three VPS images in CI, publishes immutable multi-architecture GHCR tags on main, and verifies each commit-specific tag against its published digest. The wake workflow resolves and deploys all three by digest; it does not compile application code on the VPS.
- Secret values are not committed, printed, or assumed to exist. Until the token and matching journal credentials are provisioned and the PR changes are merged/deployed, the wake dispatch and journal service remain source-implemented but not production-operational.
## 12. 100,000 genuine DAU capacity gate

The 100K DAU target is defined and mathematically budgeted in [`docs/capacity/100k-dau-free-tier-capacity-gate.md`](../capacity/100k-dau-free-tier-capacity-gate.md). The model is part of `npm run test:cloudflare-free-tier`. It is a quota-planning guard, not proof of live capacity: the required Worker-bypass fraction, per-DAU D1 read/write rates, peak concurrency, latency and fault recovery must be measured on isolated staging before the target can be certified. The current Free Worker request ceiling is the first likely constraint; D1 batching alone cannot remove it. Do not enable public snapshot reads until privacy, deletion and moderation invalidation are implemented and verified.


## Fusion shared-cache optimisation (31 December 2026)

The Main Worker now coalesces public feed-engagement aggregates across viewers in the same Cloudflare edge location. The cache key is a SHA-256 fingerprint of the sorted post-key set; raw post keys, account IDs, cookies and bearer tokens are not part of the cache URL. Shared values include public aggregate reaction, repost, comment, bookmark, quote and view counts, public community activity totals and poll totals. The viewer's own liked/reposted/voted state is queried separately and is never shared.

The cache has a 10-second fresh window and a 60-second stale fallback. Same-isolate concurrent misses are coalesced. View totals are included in the aggregate snapshot so the cache hit avoids a separate D1 view-count query. The former per-request D1 feed_engagement_versions read and per-mutation version-row writes are removed; public aggregate counters are deliberately eventually consistent for up to the short TTL. Durable mutations remain immediate and authoritative.

**Accounting caveat:** this is a Worker Cache API cache. Every HTTP request still invokes the Main Worker and counts against the Worker request allowance. It reduces D1 reads, query fan-out, D1 write amplification and duplicate calculations; it does not create a Worker-request bypass. Cache locality is per Cloudflare data centre, not globally coherent. Measure hit/miss/stale ratios by colo.

The unified /api/public/posts route remains no-store because public feed membership can change when Blogger sync, account privacy, deletion or moderation changes. Do not turn on public feed response caching or the optional VPS snapshot read path until a verified revocation index and privacy/deletion/moderation invalidation tests are in place. Never cache authenticated or personalized responses, private-community data, private messages, OAuth tokens or tokenized Blogger player URLs.

The CDN compatibility repository remains a conformance/test toolkit, not a production media cache or byte proxy. Direct verified Blogger-hosted media continues to stream from Blogger. The Fusion mesh validates versioned contracts and repository receipts; it is not a live request or invalidation bus.


## Tiered Workers Cache for shared public feed pages

The Main Worker already has Workers Cache enabled in Wrangler. The unified /api/public/posts endpoint now opts only canonical public page shapes (12/30/50/100 items, supported offsets and bounded depth) into the Worker-level tiered cache. The response carries the blueski-public-feed-v1 cache tag and a 10-second Cloudflare-only TTL; browser cache lifetime remains zero. Non-canonical pages and D1 read-quota fallback snapshots remain no-store.

The tiered Workers Cache can serve a cache hit without executing Main Worker code and collapses simultaneous requests for the same key. Cache tags are purged after member Blogger WebSub/manual/scheduled synchronization, native publishing, public-source changes and profile privacy updates. If purge is unavailable, the 10-second edge TTL is the maximum fallback freshness window. Private posts, personalized feeds, private communities, messages and viewer-specific state are never shared.

**Quota accounting:** Worker-level cache hits still count as Workers requests, although they bypass Worker execution and CPU. The separate Cache API aggregate cache is local to a data centre and is used to reuse aggregate D1 results inside Main; Cache API hits still require Main Worker execution. Do not confuse the two cache layers or count either as a reduction in the 100,000/day HTTP request allowance.
