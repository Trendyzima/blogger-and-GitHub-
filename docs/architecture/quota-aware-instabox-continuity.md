# Quota-aware Cloudflare–Instabox continuity

**Status:** quota-control-plane contract; no production takeover is enabled by this document.

## Scope

Prevent Blueski outages caused by Cloudflare daily/monthly product allowances being exhausted, and automatically return eligible workloads after provider-confirmed refresh. Public domains remain blueski.top, www.blueski.top, and api.blueski.top. Existing accounts, credentials, Blogger grants, ownership and data remain untouched.

This document intentionally does not re-specify D1 write journaling. The Main Worker adapter/replay code and the isolated backend cmd/d1-journal service now exist in source; the service remains disabled and has no configured private ingress. Reuse that single reaction.set.v1 contract; do not create parallel endpoints, journals, health checks or readiness services.

## Forensic architecture findings

- D1 write exhaustion and Worker request/CPU exhaustion are different failure classes.
- The current VPS Compose workload hosts bounded Blogger video-feed metadata ingestion and the signed Route 1 Blogger publishing relay (256 MiB memory, 0.5 CPU, bounded state/spool, private tunnel ingress). It is not a general Blueski API origin, identity authority or D1 mirror. The relay has its own Access/HMAC authentication, bounded admission and durable minimal operation receipts.
- Its /healthz and /readyz endpoints primarily describe the bounded ingestion process and spool; they do not prove general API readiness. Route 1 publishing admission is independently enforced by the authenticated /v1/publish handler and must be tested directly.
- A D1 journal can protect explicitly approved writes after a Worker executes and identifies a classified D1 write failure. It cannot help if the request is rejected before Worker code runs.
- Worker request/CPU quota continuity requires an independently reachable ingress path that can serve the existing public hostnames without depending on the exhausted Worker execution path. This must be proven in isolation before any DNS/route change.
- The existing perf/upstream-quota-and-rate-limit-guard branch is 53 commits ahead and 2,659 behind current main and diverged across runtime, schema, Wrangler and workflows. Do not merge or cherry-pick it wholesale as a quota solution; review individual changes against current main if a specific fix is needed.

## Resource-specific policy

| Resource | Evidence required | Response |
|---|---|---|
| D1 writes | Classified D1 write error plus provider/account usage evidence where available | Follow the existing reaction.set.v1 journal contract only after the feature flag, private ingress and D1-capacity gates are verified |
| D1 reads | Classified read failure and current usage evidence | Serve only policy-approved bounded public cache; fail closed for private or freshness-sensitive reads |
| Worker requests / CPU | Provider usage/analytics plus externally observed request failure | Use independently reachable ingress only after the alternate origin is implemented and tested |
| Other Cloudflare products | Product-specific usage, reset boundary and error classification | No generic fallback; add an adapter only when a concrete dependency exists |
| Blogger API quota | Google/Blogger quota response | Backoff and defer that member's Blogger operation; do not change publishing ownership |
| VPS capacity | Service-specific readiness, disk, memory, spool and queue-depth signals | Withdraw readiness and apply backpressure; never accept beyond configured bounds |

A missing or stale metric is UNKNOWN, not spare capacity. A quota event for one product must not disable unrelated healthy products. Do not hard-code free-tier limits as permanent values.

## Independent quota observer

The observer must remain operational when Cloudflare Worker execution is unavailable. It must not depend solely on the Worker, D1, a Cloudflare Queue, or a Cloudflare Cron Trigger that shares the exhausted resource.

Before implementing provider adapters, inventory the actual Cloudflare products used in production and verify which account-level usage/analytics endpoints, limit values, reset timestamps and alert permissions are available to the connected account. Never guess the account's plan, quotas or reset boundaries.

Persist aggregate samples with:
- provider and product identifier;
- metric name, observed value and unit;
- provider-reported limit when exposed;
- usage window start/end and next reset when exposed;
- observation timestamp, source and freshness;
- request status/error class and observer version.

Do not store user identifiers, post bodies, access tokens, Blogger credentials, private URLs or other personal payloads in telemetry.

Thresholds are per resource and configurable. Use warning, critical and hard-limit states with hysteresis and consecutive observations. Keep an explicit UNKNOWN state for missing, stale or contradictory telemetry. Local request counters may warn early but cannot substitute for provider-reported account usage.

## Failover controller

Use one persisted controller/state machine for the platform rather than creating per-service watchdogs:

- PRIMARY: Cloudflare product is healthy with sufficient verified headroom.
- DEGRADED: threshold approached; shed nonessential work and preserve probe/recovery headroom.
- TAKEOVER(resource): verified resource-specific exhaustion; route only to a separately implemented and tested adapter.
- RECOVERING(resource): provider confirms refresh and primary health probes pass; reconcile pending work before returning writes.
- SAFE_DEGRADED: no safe destination exists; return explicit retryable errors rather than false success or lost writes.

Persist each transition with resource, reason, metric sample, threshold, timestamp, controller version and unique transition ID. Transitions must be idempotent, fenced against concurrent controllers, and protected against flapping. The observer/controller must have an independently reachable control path and a bounded local durable state store on the VPS.

## Worker quota continuity without turning Instabox into a general API origin

Cloudflare documents Workers Route Fail Open for the daily request quota (Error 1027): the Worker is bypassed and the request behaves as if no Worker were configured. This only works when a real origin already exists behind a normal Worker Route. It is not a universal bypass for CPU/memory limits, monthly spending-limit exhaustion or D1 failures.

The current production api.blueski.top binding is a Worker Custom Domain (custom_domain = true), where the Worker itself is the origin. There is no external API origin behind it.

**Architecture boundary:** Instabox is a bounded continuity partner for the explicitly approved D1 command journal, temporary metadata/video-ingestion staging, and the signed Route 1 Blogger publishing relay. Route 1 requires the VPS relay; Route 2 is a direct client-to-Blogger path that bypasses the VPS but still requires Main/D1 admission and canonical reconciliation. Do not turn Instabox into a general-purpose Blueski API origin or repurpose it as a database mirror. A general API origin would materially expand the VPS role and requires a separate explicit architecture change.

Therefore:
- Worker daily request quota (Error 1027): the request may be rejected before Main Worker code runs, so neither Route 1 dispatch nor Route 2 admission can execute. Use verified Cloudflare account entitlement/plan, request budgeting, admission controls and graceful degraded behaviour. The existing VPS Route 1 relay is a publishing executor, not an independent API origin; Route 2 also requires Main/D1 admission and is not a Worker-quota bypass. Full API fail-open still requires a separately approved, independently reachable API origin.
- Worker CPU/memory errors: classify separately (for example Error 1102 is a memory-limit outcome). Native daily request Fail Open is not a general CPU/memory escape hatch. Reduce per-request work, bound payloads and degrade nonessential operations.
- Worker monthly spending limit / Error 1103: treat as a separate account billing/plan state. Billable Usage is updated daily and cannot be treated as a real-time signal. Use provider-confirmed account configuration and budget alerts; do not invent a monthly request limit.
- D1 daily row-read/row-write exhaustion: these are application-level D1 failures while the Worker is executing. Use the explicitly scoped, signed, idempotent D1 command-journal protocol only for eligible allowlisted writes, and safe-read degradation for reads. Both Blogger publishing routes still require Main/D1 admission and canonical receipt reconciliation; the current journal allowlist does not include Blogger post publication. The journal source implementation exists in Main and the backend repository, but D1_JOURNAL_ENABLED remains false and no private ingress is configured; it is not active failover.
- Cloudflare-wide/DNS/edge outage: this is a different failure domain. Do not claim Instabox can preserve the same public hostname without a separately designed and approved ingress path.

Do not change the production api.blueski.top Custom Domain, DNS record, Worker routes or certificate configuration as part of this work.

## Reuse existing continuity contracts

- D1 command-journal source implementation: Main Worker adapter/replay plus backend cmd/d1-journal; disabled by default, loopback-only, no private ingress or production secrets configured.
- Ingestion VPS readiness admission: PR #878.
- Bounded metadata-ingestion /readyz implementation: backend PR #760.

Extend those implementations only where their current contracts are insufficient. Avoid duplicate readiness endpoints, duplicate journals, duplicate schedulers or duplicate health services. If a shared controller needs new fields, extend the existing schema and interfaces compatibly rather than creating a competing state store.

## Implementation and verification sequence

1. Inventory current production Cloudflare bindings and product usage telemetry sources; record actual limits/reset metadata only when provider evidence exists.
2. Inventory existing VPS deployment, ingress, firewall, disk and service capacity using the approved non-browser deployment channel. Do not assume access or invent host facts.
3. Implement one independent quota observer and one persisted controller, with tests for stale metrics, provider API errors, contradictory samples, thresholds, hysteresis and concurrent transitions.
4. Validate and stage the existing bounded D1 journal source implementation; do not build a duplicate service, generic SQL mirror or general API origin.
5. Keep Worker request/CPU exhaustion on the Cloudflare plan/admission/degradation path; Route 1 is not a full API origin and Route 2 still requires Main/D1 admission. A separate API origin requires its own explicit architecture approval.
6. Add product-specific adapters only for confirmed production dependencies.
7. Test daily and monthly refresh using controlled simulated provider samples and isolated quota/error injection. Never exhaust a live production quota as a test.
8. Enable production takeover only after end-to-end evidence and explicit authorization.

## Acceptance criteria

- Quota observation and state transitions continue while Cloudflare Worker execution is unavailable.
- Each resource has a verified metric source, units, limits/reset metadata where available, freshness SLA and tested classification.
- A resource-specific event cannot trigger unrelated service failover.
- Takeover targets have independent reachability, verified readiness and bounded capacity.
- D1 writes use the existing signed, idempotent journal contract; accepted commands are never silently dropped.
- Worker request/CPU exhaustion is not represented as covered by the D1 journal; full API continuity requires a separately approved origin and independently proven ingress.
- Daily and monthly recovery is based on provider-confirmed refresh and successful health/reconciliation probes.
- No production DNS, routes, secrets, accounts, credentials, Blogger grants or user data are changed without explicit approval.


## Verified Cloudflare telemetry sources and limits (2026-12-27)

- Cloudflare's published Workers Free limits currently list 100,000 requests/day and 10 ms CPU time per invocation. These are plan-specific published figures, not proof that this account is on Free or that the account has no paid overrides. Verify the account entitlement before configuring a hard limit.
- Cloudflare's published D1 Free allowances currently list 5 million rows read/day and 100,000 rows written/day. Treat read and write budgets as separate resources. Do not convert D1 row counts into SQL query counts.
- Cloudflare's current Billable Usage API is GET /accounts/{account_id}/billable/usage and requires Billing Read permission. Its usage records are updated daily, so it is useful for daily/monthly reconciliation and cost/usage review, but it is not a real-time hard-limit signal. The older /billing/usage endpoint is deprecated.
- The GraphQL Analytics API exposes workersInvocationsAdaptive with request/error/CPU aggregates. It uses adaptive sampling; sampleInterval above 1 means the values are estimates. These analytics are operational indicators, not Cloudflare billing truth, and estimated samples must not authorize a hard takeover or failback.
- Cloudflare documents Workers spending limits separately from requests/CPU limits. A spending limit can reject new invocations when its threshold is reached. Monthly spending-limit state is account-specific and must be read from account configuration/usage evidence; do not invent a monthly request quota for a Free account.
- Immediate daily protection therefore needs two signals: (a) independent probes that classify the actual edge failure as a quota rejection for a named product/resource, and (b) fresh operational usage telemetry with its sampling/freshness recorded. Delayed billable-usage data alone cannot guarantee pre-exhaustion takeover.

Official references:
- Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Billable Usage API: https://developers.cloudflare.com/api/billing/usage/methods/get-account-usage-v2/
- Billable Usage API launch and daily data freshness: https://blog.cloudflare.com/billable-usage-api
- Workers analytics: https://developers.cloudflare.com/workers/observability/metrics-and-analytics/
- GraphQL analytics limits and sampling context: https://developers.cloudflare.com/analytics/graphql-api/limits/
- GraphQL Analytics is not a billing measure: https://developers.cloudflare.com/analytics/graphql-api/


## Native fail-open evidence references

- Workers daily request limit, Error 1027 and route Fail open / Fail closed: https://developers.cloudflare.com/workers/platform/limits/
- Workers route mode and origin-server behaviour: https://developers.cloudflare.com/workers/configuration/routing/routes/
- Custom Domains create Worker-origin DNS records: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- Workers Routes API changelog documents the request_limit_fail_open route field: https://developers.cloudflare.com/changelog/post/2025-04-15-workers-api-fixes/
- D1 daily read/write quota errors and midnight UTC reset: https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/


## Verified implementation status (forensic correction, 27 December 2026)

- The earlier PR #879 documented the protocol; subsequent Main Worker and backend commits now provide the adapter, loopback HTTP handler, bounded durable command storage, replay and D1 idempotency/acknowledgement source. None is deployed or enabled.
- Main PR #878 and backend PR #760 add a readiness-gated metadata-ingestion lane. This is not a general API service or API failover origin.
- Backend PR #761 now extracts quota policy, Cloudflare telemetry, bounded state and an advisory observer into a standalone quota-observer service that does not depend on PostgreSQL or D1. It exposes only loopback health/readiness and an authenticated aggregate status endpoint. The observer never treats Workers Analytics as authoritative hard-limit evidence. The service is source-only and is not in the approved VPS Compose deployment.
- The approved root docker-compose.yml still contains only the bounded video-feed-ingest service. The new quota-observer image has its own Dockerfile but is not yet deployed or added to the root Compose.
- There is currently no deployed VPS quota observer/controller, no general API origin and no operational D1 write journal. The bounded journal and advisory quota-observer source exist in the backend repository, but the journal is not in the approved root Compose runtime and remains disabled. Treat these as source-ready staging work, not active failover.
