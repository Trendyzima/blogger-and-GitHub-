# Quota-aware Cloudflare–Instabox continuity

**Status:** implementation contract and rollout gate. This document does not activate production failover, change DNS, change Worker routes, deploy VPS software, or modify user data.

## Objective

Keep Blueski available when a Cloudflare daily or monthly allowance is exhausted, and return eligible workloads to Cloudflare after capacity refreshes. The Instabox VPS is a continuity partner, not a second unrestricted platform.

Public domains remain \`blueski.top\`, \`www.blueski.top\`, and \`api.blueski.top\`. Member-owned Blogger publishing and media ownership remain unchanged. Existing accounts, credentials, Blogger grants and records are out of scope for replication or migration.

## Critical distinction: quota exhaustion is not one failure

The controller must classify each resource independently:

| Resource/failure | Detect | Continuity action | Authority |
|---|---|---|---|
| D1 write allowance/capacity | Classified D1 write error plus independently observed usage/limit | Journal only explicitly allowlisted domain commands on VPS; acknowledge pending; replay idempotently | D1 remains canonical |
| D1 read allowance/capacity | Classified read error and usage signal | Serve only safe, bounded cached public reads; reject private/stale-sensitive reads; do not pretend VPS is a replica | D1 remains canonical |
| Worker request/CPU allowance | Cloudflare usage/analytics signal and externally observed edge response | Requires a request path that bypasses the exhausted Worker execution plane; VPS readiness alone cannot fix a request rejected before Worker code runs | No automatic route change until separately authorized and proven |
| Cloudflare Queue/other product allowance | Product-specific usage and error classification | Use the existing durable outbox or bounded VPS lane only where a tested adapter exists | Product-specific |
| Blogger API quota | Google/Blogger response classification and per-member quota telemetry | Defer and retry with jitter; do not switch Blogger ownership or impersonate another blog | Member's Blogger blog |
| VPS capacity exhausted | VPS readiness, disk, memory, spool depth and process health | Withdraw VPS readiness; apply backpressure; keep unaffected Cloudflare workloads live | No unbounded queueing |

A D1 journal does \`not\` protect against a Worker request quota that prevents the Worker from executing. A VPS \`/readyz\` endpoint does \`not\` provide user traffic takeover by itself. Do not report either as full platform failover.

## Control plane and state machine

The controller must run independently of the Cloudflare Worker it is protecting. It may use the VPS agent plus an independently scheduled/observed control channel. Do not make a Cloudflare Worker the sole quota monitor or failover authority.

States:

- \`PRIMARY\`: Cloudflare is healthy and below configured warning thresholds.
- \`DEGRADED\`: a resource approaches its threshold; reduce nonessential work and preserve headroom.
- \`TAKEOVER(resource)\`: a specific resource reaches a verified hard limit or sustained classified failure; route only workloads with a tested fallback adapter.
- \`RECOVERING(resource)\`: usage has refreshed and primary health probes pass; drain/reconcile pending work before routing new writes back.
- \`PRIMARY\`: return only after consecutive successful probes and a clean reconciliation checkpoint.
- \`SAFE_DEGRADED\`: neither side can safely accept a workload; return explicit retryable errors rather than lose or misrepresent writes.

Every transition must be persisted with reason, resource, observed value, configured threshold, timestamp, controller version and transition ID. Duplicate signals must be idempotent. Use hysteresis and consecutive samples to prevent flapping.

## Quota telemetry and thresholds

- Read usage from the authoritative provider usage/analytics source for each product where the account exposes it; independently record API errors and telemetry freshness.
- Use configurable warning and takeover thresholds per resource. Do not hard-code free-tier limits as permanent constants.
- A stale/missing telemetry sample is \`UNKNOWN\`, never \`0%\` or proof of spare capacity.
- Distinguish daily reset windows from monthly billing-cycle refreshes using provider-reported boundaries; do not assume midnight in Kenya or UTC without evidence.
- Use local request/error counters as early-warning telemetry, not as a substitute for provider-reported account usage.
- Emit aggregate metrics only; never put user IDs, credentials, post bodies, Blogger tokens or private media URLs in quota telemetry.
- Keep a reserve for health probes, reconciliation and essential control-plane traffic. Do not let nonessential jobs consume the reserve.

## Instabox admission and safety

The current VPS deployment contract is a tightly bounded metadata-only Blogger video-ingestion worker (256 MiB memory, 0.5 CPU, bounded spool, localhost listener behind the existing authenticated ingress). Its \`/readyz\` reports whether that specific worker can accept metadata jobs. It is not currently a general API origin or complete Blueski runtime.

Before any additional continuity workload is enabled, it needs a separate reviewed service contract, capacity budget, authentication boundary, health/readiness checks, persistent storage policy, restart recovery, rate limits and end-to-end tests. Never silently broaden the existing metadata-ingest container into an identity service, unrestricted database, or permanent media origin.

For the D1 command journal:
- D1 remains canonical; VPS journal is bounded and temporary.
- Store versioned, signed, allowlisted domain commands, not SQL or database snapshots.
- Commit durably before returning a queued acknowledgement.
- Use stable idempotency keys, entity versions, expiry, leases/fencing and replay receipts.
- Reject authentication, OAuth, credential, account deletion, payment settlement, moderation and other security-sensitive writes until each has a dedicated reviewed protocol.
- On disk/row/age ceiling, stop accepting fallback commands and return an explicit retryable response; never discard accepted commands.
- Replay in bounded batches and compact only after D1 confirms commit.

## Required rollout order

1. Inventory the exact Cloudflare products used by production and the account-visible daily/monthly limits, reset windows, usage APIs and alert permissions. No guessed quotas.
2. Build the independent quota observer and persisted state machine; prove telemetry freshness and failure classification.
3. Implement D1-write journal continuity for one allowlisted operation end-to-end, including duplicate delivery, restart, disk-full, conflict and recovery tests.
4. Verify VPS capacity and deploy the bounded service only after the exact VPS host, credentials and deployment target are confirmed through the approved deployment channel.
5. For Worker request/CPU quota, design and test a separate ingress bypass using the existing public domains. This is a hard dependency for same-domain takeover if the Worker cannot execute. Do not alter production DNS or routes until a reviewed fallback endpoint is deployed and the cutover is explicitly approved.
6. Add product-specific adapters one at a time. No global failover switch.
7. Test quota threshold, hard exhaustion, telemetry loss, false-positive signal, VPS outage, daily refresh, monthly refresh, replay and automatic failback in isolated environments before production enablement.

## Acceptance criteria

- The quota observer continues running when Cloudflare Worker execution is unavailable.
- Every monitored resource has a documented source, limit, reset boundary, freshness SLA and alert threshold.
- A quota signal cannot trigger failover for an unrelated product.
- Every takeover target is independently reachable and reports ready with sufficient capacity.
- Writes are either committed by D1 or durably accepted as explicitly pending commands; no false success.
- Replayed commands are idempotent and reconciled against D1 before failback.
- Daily and monthly refresh are detected from provider evidence, not guessed timers.
- Same-domain Worker quota continuity is not called complete until an isolated end-to-end ingress-bypass test proves it.
- No production DNS, routes, secrets, accounts, credentials, Blogger grants or user data are changed by this contract.
