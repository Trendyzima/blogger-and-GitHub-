# Quota-aware Cloudflare–Instabox continuity

**Status:** quota-control-plane contract; no production takeover is enabled by this document.

## Scope

Prevent Blueski outages caused by Cloudflare daily/monthly product allowances being exhausted, and automatically return eligible workloads after provider-confirmed refresh. Public domains remain blueski.top, www.blueski.top, and api.blueski.top. Existing accounts, credentials, Blogger grants, ownership and data remain untouched.

This document intentionally does not re-specify D1 write journaling. The dedicated D1 command-journal contract is tracked separately in PR #879 (docs/D1_WRITE_CONTINUITY_INSTABOX.md). VPS metadata-ingestion readiness is covered by PR #878 and backend PR #760. Reuse those contracts; do not create parallel endpoints, journals, health checks or readiness services.

## Forensic architecture findings

- D1 write exhaustion and Worker request/CPU exhaustion are different failure classes.
- The current VPS Compose workload is a bounded metadata-only Blogger video-ingestion service (256 MiB memory, 0.5 CPU, bounded spool, loopback listener). It is not a general Blueski API origin.
- Its /healthz and /readyz endpoints describe that ingestion service only. They do not prove alternate API readiness.
- A D1 journal can protect explicitly approved writes after a Worker executes and identifies a classified D1 write failure. It cannot help if the request is rejected before Worker code runs.
- Worker request/CPU quota continuity requires an independently reachable ingress path that can serve the existing public hostnames without depending on the exhausted Worker execution path. This must be proven in isolation before any DNS/route change.
- The existing perf/upstream-quota-and-rate-limit-guard branch is 53 commits ahead and 2,659 behind current main and diverged across runtime, schema, Wrangler and workflows. Do not merge or cherry-pick it wholesale as a quota solution; review individual changes against current main if a specific fix is needed.

## Resource-specific policy

| Resource | Evidence required | Response |
|---|---|---|
| D1 writes | Classified D1 write error plus provider/account usage evidence where available | Follow the existing PR #879 journal contract only for enabled operation adapters |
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

## Same-domain ingress continuity: prefer Cloudflare's native route fail-open

Cloudflare documents a native Workers Route failure mode for the daily request quota: when a Worker exceeds the Free-plan daily request limit (Error 1027), a route configured as **Fail open** bypasses the Worker and lets the request behave as if no Worker were configured. This can provide automatic quota takeover without a DNS mutation at the moment of exhaustion, but only when a real origin already exists behind the route. Cloudflare's route API exposes the per-route `request_limit_fail_open` setting (false by default). It must be explicitly enabled and verified by reading the route back; do not assume deployment defaults are safe. Cloudflare's public route schema omits this field even though the API response exposes it and the API accepts it in route updates, so test the exact account/API behaviour before automation. The dashboard also exposes a route Failure mode control. Do not confuse this with generic Worker exception handling or assume it covers every monthly spending-limit error.

For Blueski, the current authoritative `wrangler.toml` config binds `api.blueski.top` as a Worker Custom Domain (`custom_domain = true`). A Custom Domain makes the Worker the origin and Cloudflare creates DNS records for it; there is no VPS origin for a fail-open route to fall through to. The preferred target topology is therefore:

1. Build and verify a separate Blueski API origin on Instabox VPS, distinct from the bounded metadata-only video-ingestion worker.
2. Ensure that origin can safely serve the required API contract, with authentication, authorization, TLS, request limits, abuse protection, logs, and the existing D1 journal/cached-read degradation paths.
3. Establish a normal proxied DNS origin for `api.blueski.top` pointing to the verified VPS origin.
4. Convert the API Worker attachment from Custom Domain to a normal Worker Route (`api.blueski.top/*`) in front of that origin, preserving the existing Worker as the primary handler.
5. Enable and verify the route's request-limit fail-open mode. When the daily Worker request quota is exhausted, Cloudflare should bypass the Worker and send the request to the VPS origin automatically.
6. Test in an isolated staging hostname: normal requests hit the Worker; simulated quota exhaustion bypasses it; the VPS origin handles the same host/path; VPS failure is reported safely; quota refresh restores Worker handling without duplicate state or DNS races.

Do not change the production `api.blueski.top` Custom Domain, DNS record, Worker routes or certificate configuration until the VPS API origin is implemented and the staging fail-open path passes end-to-end. Do not repurpose the video-ingestion container as the API origin.

### Other exhaustion classes

- Worker daily request quota: native route fail-open is the preferred takeover mechanism once a real VPS origin is behind a normal route.
- Worker monthly spending limit / Error 1103: Cloudflare documents that spending limits can block new invocations, but the exact route fail-open behaviour for this case must be tested; do not assume it is identical to Error 1027.
- Worker CPU/memory runtime limits: route fail-open behaviour must be tested separately; do not treat an ordinary application exception or a 1102 response as a daily quota event.
- D1 daily row-read/row-write limits: these are application-level D1 errors while the Worker is executing. Reuse PR #879 for eligible writes and the existing safe-read/cache policy; route fail-open does not itself make D1 available.
- Cloudflare Billable Usage API data is updated daily, so it is not a real-time signal for monthly spend-limit takeover. A fresh explicit edge rejection signal is required for immediate classification.

## Reuse existing continuity contracts

- D1 write journal, command allowlist, replay and consistency: PR #879.
- Ingestion VPS readiness admission: PR #878.
- Bounded metadata-ingestion /readyz implementation: backend PR #760.

Extend those implementations only where their current contracts are insufficient. Avoid duplicate readiness endpoints, duplicate journals, duplicate schedulers or duplicate health services. If a shared controller needs new fields, extend the existing schema and interfaces compatibly rather than creating a competing state store.

## Implementation and verification sequence

1. Inventory current production Cloudflare bindings and product usage telemetry sources; record actual limits/reset metadata only when provider evidence exists.
2. Inventory existing VPS deployment, ingress, firewall, disk and service capacity using the approved non-browser deployment channel. Do not assume access or invent host facts.
3. Implement one independent quota observer and one persisted controller, with tests for stale metrics, provider API errors, contradictory samples, thresholds, hysteresis and concurrent transitions.
4. Connect the existing D1 journal to the controller without duplicating its command protocol; test D1-write quota separately from Worker execution exhaustion.
5. Design and test the separate ingress adapter required for Worker request/CPU exhaustion.
6. Add product-specific adapters only for confirmed production dependencies.
7. Test daily and monthly refresh using controlled simulated provider samples and isolated quota/error injection. Never exhaust a live production quota as a test.
8. Enable production takeover only after end-to-end evidence and explicit authorization.

## Acceptance criteria

- Quota observation and state transitions continue while Cloudflare Worker execution is unavailable.
- Each resource has a verified metric source, units, limits/reset metadata where available, freshness SLA and tested classification.
- A resource-specific event cannot trigger unrelated service failover.
- Takeover targets have independent reachability, verified readiness and bounded capacity.
- D1 writes use the existing signed, idempotent journal contract; accepted commands are never silently dropped.
- Worker request/CPU continuity is proven through an independent ingress path, not inferred from D1 journaling or VPS readiness.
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

- Main PR #879 changes documentation only. It defines the D1 journal protocol but does not contain a journal HTTP handler, durable command storage, replay loop, or D1 idempotency/acknowledgement implementation.
- Main PR #878 and backend PR #760 add a readiness-gated metadata-ingestion lane. This is not a general API service or API failover origin.
- Backend PR #761 now wires an advisory-only quota observer and internal-token-protected aggregate status endpoint into the existing control-plane source, alongside quota policy, Cloudflare telemetry client and bounded local state. The observer never treats Workers Analytics as authoritative hard-limit evidence. The latest integration changes are awaiting CI; the control-plane is still not part of the currently approved VPS Compose deployment.
- The approved root docker-compose.yml still contains only the bounded video-feed-ingest service. The separate control-plane/Dockerfile exists, but the root production Compose does not build or run it.
- Therefore there is currently no deployed VPS quota observer/controller, no general API origin, and no operational D1 write journal. The advisory observer and internal status endpoint exist in an unmerged source branch only. Treat all as implementation work, not active failover.
