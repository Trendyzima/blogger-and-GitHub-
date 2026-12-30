# Blueski unified platform contract

## One platform, three cooperating infrastructure organs

Blueski is one logical platform and one coordinated operational service. Blogger, Cloudflare and the Instabox VPS are infrastructure organs behind the same platform contract; they are not independent user-facing products and must not expose competing ownership or authority.

### Responsibilities and authority

- **Blogger — creator publishing and originals.** Each creator publishes through their own Blogger account. Creator-owned posts and media remain on that creator's blog. Blueski synchronizes and presents those posts through unified feeds. Blogger does not store platform journals, VPS snapshots, quota telemetry or private platform state.
- **Cloudflare — primary platform control and data plane.** Workers coordinate platform requests and integrations. D1 remains the authoritative platform data layer for platform records. Identity, account ownership, payments, private-community authorization and moderation authority remain on the primary trusted path.
- **Instabox VPS — bounded continuity and staging organ.** It runs only approved continuity services: the idempotent journal for explicitly allowlisted operations, disposable public-feed snapshots, and short-lived video-ingest staging. It is never an unrestricted D1 mirror, permanent media origin, or authority for security-critical decisions.

## Shared lifecycle

All three organs participate in one observable lifecycle coordinated by the platform:

1. **Normal:** Worker routes creator publishing to the creator's own Blogger blog and platform operations to D1. VPS services remain bounded and available for approved supporting work.
2. **Pressure detection:** Only exact, resource-scoped provider signals or classified D1 quota errors can trigger the relevant continuity lane. Request counts must never be represented as authoritative provider quota percentages.
3. **Continuity activation:** Worker emits a metadata-only, authenticated, idempotent wake signal directly to the Backend lifecycle workflow. Wake delivery, provider readiness, tunnel readiness and service health are separately observed; dispatch success alone is not readiness.
4. **Bounded operation:** Only allowlisted operations may use VPS continuity. Public snapshots contain public-feed fields only, have strict TTL/count/byte limits, and are disposable. Journal acceptance is durable before acknowledgement; accepted unacknowledged commands and sequence state are never evicted.
5. **Reconciliation:** Journal replay is ordered and idempotent. An operation is acknowledged only after authoritative D1 application is confirmed. Temporary staging copies are reclaimed only after confirmed commit/reconciliation.
6. **Failback:** Return a resource to D1 only after authoritative quota-renewal/recovery evidence, three healthy D1 probes, and completed idempotent replay. Failback must be remotely callable, authenticated, auditable and safe to retry.
7. **Degraded mode:** If VPS, credentials, tunnel or journal are unavailable, fail closed for security-critical operations and return bounded retryable/unavailable responses for supported continuity operations. Never silently acknowledge an unpersisted write.

## Integration contract

- One canonical platform API and one user experience; internal routing may select Blogger, D1 or VPS by operation and health.
- Explicit, versioned, authenticated service-to-service contracts; least-privilege credentials; distinct journal and video-ingest HMAC keys; no secrets in source, logs or user-visible output.
- Webhooks are signed, timestamp-bounded, replay-resistant, idempotent and acknowledged. Preserve existing webhook registrations and configurations; do not overwrite or duplicate endpoints.
- Resource ownership, data classification, TTL, size limits, quotas and fallback policy are explicit per operation.
- Correlation IDs and health/status signals allow an operator to trace a user operation across Worker, Blogger, D1, VPS, journal and replay without logging private content or credentials.
- DNS and public hostnames remain unchanged unless separately authorized. No migration, cutover or modification of existing registered accounts is part of this contract.

## Non-negotiable safety boundaries

Blogger creator originals are never capacity-reclamation candidates. D1 remains authoritative. VPS snapshots may be expired or LRU-evicted within their dedicated bounded store; journal commands, accepted pending work, idempotency records required for replay, and creator originals may not be evicted to free space. Reclaim video staging only after expiry or confirmed commit. Capacity exhaustion must reject optional work and degrade safely rather than destroy essential state.

## Definition of done

The platform is not considered unified merely because the services can communicate. Evidence must cover end-to-end routing, wake delivery, provider and tunnel readiness, live snapshot persistence/expiry/eviction/recovery, journal acceptance/replay/acknowledgement across a VPS restart, and verified failback. CI success is necessary but is not a substitute for live integration evidence.