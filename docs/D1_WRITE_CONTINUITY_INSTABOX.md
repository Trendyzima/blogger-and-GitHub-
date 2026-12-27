# D1 write continuity through Instabox

**Status:** implementation contract; production failover is not yet enabled.

## Purpose

Keep Blueski usable when Cloudflare D1 temporarily rejects writes or is unavailable. This is an application/data continuity mechanism. It does not change DNS, nameservers, domains, Worker routing, or the public origin.

Public domains remain `blueski.top`, `www.blueski.top`, and `api.blueski.top`. Instabox is reached over its existing authenticated service channel; it is not a public alternate website or a replacement product API.

## Authority and roles

- Cloudflare Workers + D1 remain the primary application and canonical data store.
- Instabox provides a bounded, durable **command journal** for explicitly approved write operations during a D1 write outage.
- Blogger remains the canonical owner of each member's Blogger posts and original media.
- Instabox does not become a second unrestricted SQL database, account/session authority, or permanent media origin.
- Existing registered accounts, credentials, Blogger grants, and records are not migrated, rewritten, or bulk replicated.

This is not generic SQL mirroring. Do not capture and replay arbitrary SQL statements. Convert supported operations into versioned domain commands with explicit authorization, validation, idempotency and conflict rules.

## Request and acknowledgement protocol

1. The Cloudflare Worker authenticates the caller using existing primary identity/session checks and validates authorization while D1 reads remain available.
2. A write command receives a stable UUID idempotency key, actor ID, operation name/schema version, target entity key, expected entity version, creation time, expiry, and minimal validated payload. It must not contain passwords, OAuth tokens, session secrets, private Blogger content, signed media URLs, or unnecessary personal data.
3. Cloudflare first attempts the canonical D1 transaction. If D1 returns a classified transient write-unavailable/capacity error, the Worker may submit only an allowlisted command to Instabox.
4. Instabox authenticates the Cloudflare service request (HMAC, timestamp, nonce, body digest), validates the operation schema and bounds, and durably commits the command to its journal before acknowledging it.
5. The client receives an explicit **queued/pending** result, never a false claim that the canonical D1 mutation has already committed. The API returns the stable command ID so retries remain idempotent.
6. A reconciler leases journal entries, revalidates them, applies them to D1 in a transaction, and records the D1 acknowledgement. Retries are at-least-once; effects are exactly-once through idempotency and unique command IDs.
7. After D1 recovers, the reconciler drains the backlog in bounded batches, verifies resulting entity versions and payload digests, and marks commands complete only after D1 confirms commit.
8. Failback is automatic only after consecutive successful D1 write probes and reconciliation checks. Do not send new writes to both stores concurrently.

## Safety and consistency rules

- One authoritative writer per entity at a time. D1 is primary; Instabox is a temporary journal, not a competing writer.
- Journal acceptance is not the same as business mutation success. UI/API responses must expose pending state until D1 confirms application.
- Commands have stable IDs, entity versions, expiry, bounded payloads, and unique constraints. Duplicate retries return the original status.
- Reject stale expected versions and conflicting updates. Never use last-write-wins for privacy, blocks, moderation, ownership, deletion, account status, payment, or security state.
- Use tombstones for deletion and preserve ordering where an operation depends on an earlier operation.
- Commands that cannot be safely authorized without D1 are unavailable during a D1 outage; do not bypass authorization or infer permission from client input.
- Do not fail over account creation, login, OAuth callbacks, password/credential changes, Blogger token refresh, M-Pesa/payment settlement, moderation, or account deletion until each has a dedicated reviewed protocol and proof of safe authorization/consistency.
- Never queue raw SQL, bearer tokens, private posts, video bytes, or full user profiles.
- When the Instabox journal reaches its configured byte/row/age limits, reject new fallback writes with a clear retryable error. Never silently discard accepted commands.

## Initial eligible command candidates

Enable only after each has a dedicated D1 transaction adapter, command schema, authorization tests, and replay tests:

- Idempotent Like/Unlike and Boost/Undo for supported public objects.
- Follow/Unfollow for public profiles, subject to block/private-account checks.
- New public comments/replies only after moderation, visibility and ownership checks are represented in the command contract.

These candidates are not automatically enabled by this document. Keep all other writes on D1 until explicitly implemented and verified.

## Health, backpressure and recovery

Track D1 write probe result/error class, journal depth/oldest age, accepted/rejected counts, replay throughput, retry count, conflict count, dead-letter count, and reconciliation lag. Expose aggregate health only; never expose user or payload data.

- D1 read availability and D1 write availability are separate health signals.
- A single transient failure may trigger bounded retry; sustained classified write failures open the fallback circuit.
- Do not treat schema errors, authorization failures, invalid SQL, constraint violations, or programming bugs as capacity outages.
- Journal writes require durable storage and a successful fsync/transaction before returning accepted.
- Use bounded exponential backoff with jitter, leases/fencing, dead-letter handling, and operator-visible replay controls.
- Keep the journal append-only until D1 commit is verified; only then compact/expire according to retention policy.
- Recovery must be idempotent across process restart, duplicate requests, delayed events, and reordered delivery.

## Rollout gates

1. Identify and record the exact current D1 failure class and limit; do not infer quota exhaustion from generic errors.
2. Implement the journal endpoint and durable bounded storage on Instabox with authenticated request/acknowledgement.
3. Implement one eligible operation end-to-end, including D1-primary path, controlled D1-write failure, journal acceptance, replay, duplicate replay, and failback.
4. Prove authorization, privacy, block, version conflict, retry, restart recovery, disk-full behavior, and no-loss under fault injection.
5. Add per-operation metrics and alerts; verify journal capacity against the actual VPS plan.
6. Expand the allowlist incrementally. Do not enable a global database failover switch before every write path has an explicit adapter.

No production DNS, domain, secrets, Worker routes, account data, or Blogger data are changed by this contract.
