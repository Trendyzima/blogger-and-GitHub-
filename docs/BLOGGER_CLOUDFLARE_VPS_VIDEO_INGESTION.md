# Blogger + Cloudflare + bounded VPS video-ingestion architecture

**Status:** owner-directed architecture contract; implementation and live capacity acceptance are separate gates.

## 1. Authority and ownership

Testagram uses three cooperating layers, with deliberately non-overlapping responsibilities:

- **Blogger — member-owned publishing and durable public media origin.** Every member publishes through their own connected Blogger blog. The connected blog ID, post ID, author role, OAuth grant and post ownership are verified per member. No central Testagram Blogger account is substituted.
- **Cloudflare — authoritative product control plane.** Main Worker/Pages and D1 own Testagram identity, authorization, connected-blog ownership, canonical social records, video metadata, feed eligibility, pagination, federation endpoints, moderation, idempotency and durable job state. D1 stores metadata and job state, never video bytes.
- **Instabox VPS — optional, bounded worker, not a second product authority.** Its Blogger lane discovers/normalizes eligible public video-feed metadata, stages short-lived manifests and returns candidates to Main for independent validation. A separate optional ActivityPub egress lane may execute only a Main-leased outbound delivery using a one-use execution envelope. It is not the product API, identity/session authority, ActivityPub actor/inbox host, key store, follower database, durable media origin, general database, playback proxy or permanent object store.

The VPS must not be required for login, Blogger publishing, ordinary social feeds, inbound federation, or playback. If it sleeps, restarts, reaches quota, or is unavailable, Cloudflare serves the last verified D1 feed metadata and schedules later ingestion; existing videos continue to play directly from Blogger. The optional outbound federation relay is independent of this video-ingestion lane and may be disabled without affecting Main's direct ActivityPub dispatcher.

## 2. Separate optional ActivityPub egress lane

This lane is not a video-ingestion dependency and is not a second federation runtime:

1. Main claims the durable outbound delivery row in D1 and creates a unique lease/fencing token.
2. Main offers Instabox only opaque job metadata. It does not send the ActivityPub body, remote inbox URL, actor/private key, member data, Blogger credentials or media bytes in the offer.
3. Instabox authenticates the offer, enforces replay protection, TTL and capacity bounds, then retrieves a one-use execution envelope from Main bound to that job, delivery, attempt and lease. The envelope exists only in relay memory.
4. Instabox posts the exact Main-authorized, already-signed ActivityPub request to the remote inbox and reports the result through a signed acknowledgment.
5. Main verifies and durably commits the acknowledgment under the same fencing token before the VPS deletes its temporary record. Relay acceptance alone is never delivery success.
6. If the relay is unavailable before acceptance, Main sends directly. If acceptance is ambiguous, Main reconciles the same lease/idempotency key and does not race a second POST. The VPS cannot choose destinations, sign as a local actor, or change the activity.

The relay is optional and must remain fail-open to Main's direct dispatcher. It must never be used for inbound inbox traffic, WebFinger, actor documents, follows, local feed reads, Blogger publishing or playback. No production relay activation is implied by source code or this contract; activation requires verified configuration, lease migrations, Main/VPS integration tests and real remote-instance delivery evidence.

## 3. Video data path

1. A member connects a Blogger account and selects one or more blogs. Main verifies Google identity, Blogger authorization, blog ownership/writable role and stable blog ID.
2. Main schedules a bounded discovery job. The VPS may fetch Blogger public feed/API metadata for that exact connected blog, subject to the member's consent, rate limits and source allowlist. It must not enumerate unrelated blogs or use a shared Blogger credential.
3. The VPS normalizes only metadata: source blog/post IDs, canonical post URL, title/caption, publication/update time, author attribution, public visibility, Blogger video marker/player URL/direct media URL, declared MIME and stable fingerprint. It does not download existing Blogger video binaries for feed discovery.
4. Main independently validates the returned source against the member's connected blog and the exact Blogger post. Main applies public-visibility, media-host, MIME/classification, ownership, deletion and moderation checks before writing or updating D1.
5. Main's public video inventory is the only feed source for Testagram clients. Pagination uses stable cursors/order keys; duplicate feed scans are idempotent. Web and Android play verified Blogger media directly, preserving HTTP Range for direct media or using Blogger's native player for opaque `video.g?token=` URLs.
6. A video becomes visible only after exact post/media reconciliation. A discovery candidate, VPS response or queued job is never itself proof of a valid video.

### Binary staging rule

The current supported Blogger video workflow uses Blogger's native editor. The VPS therefore **does not stage, transcode, proxy or re-host existing Blogger video bytes**. Temporary VPS storage is for bounded metadata manifests, job payloads, checksums and diagnostic state only.

A future member-initiated binary spool may be enabled only after a supported, documented Blogger upload destination exists for that exact member-owned blog. Until then, video bytes go directly through Blogger's supported native editor workflow. Never invent an undocumented Blogger binary-upload endpoint, use browser-cookie replay, or store an upload on the VPS without a verified path to that member's Blogger origin.

## 4. Temporary storage and automatic reclamation

D1 is the durable queue and audit record. VPS disk is disposable scratch space.

Required defaults (all must be configurable downward to fit the actual provider plan):

- Manifest/job payload TTL: **4 hours maximum** from creation; successful delivery is deleted immediately after acknowledgment.
- Cleanup: on process startup, before every admission, after every completed/failed job, and at least every 15 minutes while the process is awake. Cleanup must not depend on a single cron invocation.
- Per-job manifest size: 256 KiB maximum; no media binary in the metadata-only mode.
- Concurrent ingestion jobs: exactly 1; no parallel Blogger fetches on the free-tier worker.
- Enforced Main admission ceiling: 6 jobs per hour globally and one scan per connected blog per 30 minutes. Main schedules at most one blog job per five-minute Cron tick and rotates by oldest successful ingestion time. Do not raise these limits without measured Blogger/provider capacity, queue-pressure, retry and end-to-end latency evidence.
- Candidate ceiling: 20 video candidates per job. The regular Main Blogger sync remains the complete source for older posts and deletion/unpublish reconciliation.
- Queue admission: bounded; reject or defer when the VPS is sleeping, at CPU/RAM/disk/inode thresholds, or when the backlog exceeds its configured ceiling.
- Disk: use a dedicated quota-limited spool directory outside container writable layers. Set a hard byte quota and inode quota from the actual plan; reserve at least 25% of the filesystem for the OS and emergency operations.
- High-water policy: at 70% spool quota, stop accepting low-priority scans; at 80%, reject new jobs and drain/expire existing jobs; at 90%, stop the worker and alert. Never delete non-expired state to make room.
- Retention: no raw OAuth tokens, cookies, passwords, private posts, private media, full environment dumps or video bytes in the spool. Redact URLs containing capability tokens from logs.
- Crash recovery: each spool item has a random ID, created_at, expires_at, checksum and state. Reconcile with D1 on restart; remove expired/orphaned files; never replay a completed job as a new publish.
- Logging: bounded rotation and retention; never log payload bodies, media URLs with tokens, or secrets.

The 4-hour TTL is an upper bound, not a promise that files must remain for four hours. Delete as soon as Main acknowledges durable acceptance. A cleanup failure must fail closed: stop admission before storage grows without bound.

## 4. VPS request security

- Main-to-VPS requests use HTTPS and a dedicated service credential, preferably HMAC-SHA256 over method, canonical path, timestamp, nonce and SHA-256 body digest. Keep the key in Cloudflare secrets and the VPS secret store; never in source, README, Actions logs or client code.
- Reject stale timestamps, reused nonces, invalid signatures, unexpected content types, oversized bodies and unknown job IDs. Use constant-time MAC comparison.
- Scope every job to an immutable member ID + connected Blogger blog ID + exact source post ID. The VPS cannot choose or override the owner/blog binding.
- The VPS returns metadata only. Main re-fetches or otherwise independently verifies critical provider facts before promotion to the public feed.
- Outbound fetches are HTTPS-only, redirect-disabled, time-limited, response-size-capped and constrained to approved Blogger/Google feed hosts. Reject IP literals, credentials, nonstandard ports, local/reserved destinations and any host not on the allowlist.
- Do not expose an unauthenticated public upload endpoint, shell, admin panel, database port, object-store API or arbitrary URL-fetch endpoint.
- No remote code execution, Docker builds, AI inference, HLS/DASH packaging, transcoding, video byte relay, or general-purpose reverse proxy on the VPS.

## 5. Resource envelope and free-tier behavior

Do not assume a free-tier plan is sufficient from its label. Record the provider's actual CPU, RAM, disk, inode, bandwidth, egress, idle-sleep, process and runtime limits before enabling the worker. Start with one worker and one concurrent metadata job. Use measured limits, not aspirational estimates.

Operational controls:
- CPU: stop admission if 15-minute usage remains above 70%; resume only after recovery.
- RAM: retain at least 25% headroom; stop optional work at 80% used and stop the worker at 90% or on OOM.
- Disk/inodes: enforce the hard spool quota and high-water rules above; do not rely on cleanup alone.
- Network: cap requests, bytes, per-host concurrency and daily egress; persist Blogger ETag/Last-Modified validators in D1 and send conditional requests so unchanged feeds return HTTP 304 without repeated feed transfer.
- Retries: exponential backoff with jitter, bounded attempts and dead-letter status in D1; never retry storms.
- Sleep policy: respect provider idle pauses and execution limits. No keep-alive pings, fake traffic or wake loops to defeat free-tier terms.
- Backpressure: Cloudflare remains available when VPS is unavailable. Discovery freshness may degrade; content already verified in D1 and Blogger playback remain available.
- Observability: report queue age/depth, admitted/rejected jobs, spool bytes/inodes, TTL deletions, oldest file age, CPU/RAM/disk, egress, error classes and provider pause state.

This design bounds Testagram's use of the VPS; it cannot guarantee that an external provider will keep a free tier free forever or never change its quotas/terms. If the provider's policy prohibits this workload, disable the VPS lane and run metadata discovery in an approved Cloudflare/GitHub-hosted path instead.

## 6. Federation is separate from the VPS

Federation must never depend on the VPS. The Main Cloudflare Worker owns WebFinger, NodeInfo, actor documents, inbox/outbox, follows, blocks, moderation, activity persistence, signing keys, delivery queues, retries and dead-letter handling. The `federation` repository supplies protocol primitives and conformance tests only.

- Testagram actor IDs are stable Testagram identities on the canonical federation origin; never derive them from Blogger blog IDs.
- Federation is opt-in per member. Only explicitly public and eligible objects are emitted as public activities.
- Verify inbound HTTP signatures against the actor's own key, enforce ActivityPub media types, bounded request bodies, authenticated actor/object ownership, idempotent activity IDs and replay protection.
- Outbound delivery uses signed requests, per-domain rate/concurrency limits, bounded exponential backoff, retry ceilings and dead-letter records. Remote failure must not block local posting or feeds.
- Remote actor/object/media fetches must reject unsafe schemes, private/reserved destinations, credentials, nonstandard ports and redirects; enforce byte/time limits and content-type/schema validation. DNS rebinding defenses require explicit validation; syntactic URL checks alone are not sufficient to claim complete SSRF protection.
- WebFinger and actor representations must preserve requested host/subject semantics, correct content negotiation and cache variation. Route ownership on apex/www/API hostnames must be inventoried before DNS or Worker route changes.
- Public Blogger video references may be serialized with attribution only after Main verifies the exact member-owned post/media reference. Federation does not copy, proxy, cache or re-host video binaries.
- Followers-only, private, encrypted, DM and private-community content/media must never be exported as public Blogger URLs or public ActivityPub objects.
- Fediverse video import remains member-assisted through Blogger's native editor until a documented provider upload API is available. Explicit redistribution rights, public visibility, block/moderation status and source deletion are rechecked before promotion.

## 7. Required acceptance tests

### VPS spool
- TTL expiration at and beyond 4 hours; immediate deletion after Main acknowledgment.
- Startup cleanup, repeated cleanup, crash between write/ack/delete, orphan cleanup and clock-skew handling.
- Byte/inode quota admission, 70/80/90% thresholds, full-disk behavior and bounded logs.
- HMAC tampering, stale timestamp, nonce replay, wrong owner/blog/post, oversized payload, malformed JSON and unauthenticated request rejection.
- VPS sleep/unavailability, retry backoff, duplicate delivery and D1 idempotency.
- Verify no video bytes, Blogger OAuth tokens, cookies or private content reach spool or logs.

### Blogger video
- Existing member-owned Blogger video discovery for every connected blog.
- Historical `BLOG_video_class` / `b-hbp-video` markup and direct Blogger CDN URL classification.
- Exact blog/post ownership, provider marker, public visibility, media URL host and MIME validation.
- D1 registration, public video API response, stable pagination, duplicate suppression and deletion/disconnect reconciliation.
- Web and Android playback, byte-range seeking, Blogger native player token preservation and playback after VPS shutdown.

### Federation
- WebFinger, NodeInfo, actor, inbox/outbox, follow/accept/reject/undo, block/unblock, delete/update, pagination and content negotiation.
- Legacy HTTP Signatures and RFC 9421 signing/verification; malformed/missing/expired signatures and actor/key mismatch rejection.
- Activity ID replay/idempotency, duplicate deliveries, shared inbox, per-domain retry/backoff, dead-letter and remote outage behavior.
- Mastodon and Misskey live interoperability, public route ownership, DNS-rebinding/SSRF defense, visibility and moderation enforcement.
- Confirm federation and existing public feeds still function with VPS fully offline.

## 8. Rollout and rollback

1. Keep the VPS lane disabled until the provider plan, live host state, data paths and terms are verified.
2. Deploy the Cloudflare/D1 job contract and run local fixture tests first.
3. Deploy the VPS worker with metadata-only mode, one concurrent job, strict spool quotas and no public upload route.
4. Enable one test member/blog using an explicit allowlist; compare VPS candidates with Main's independent Blogger verification.
5. Expand gradually only after duplicate, privacy, deletion, quota and offline-fallback tests pass.
6. Roll back by disabling the Main-to-VPS dispatch flag. D1 and Blogger remain authoritative; no data migration or login changes are needed.

**Never** clean, prune, restart, redeploy or decommission the current Instabox machine until its live processes, volumes, database, jobs, DNS consumers and backups have been inspected and reconciled. This document does not authorize destructive host operations.
