# Blogger + Cloudflare + Instabox dual-route publishing and bounded ingestion

**Status:** owner-directed active-active architecture contract. Source implementation, CI, provider configuration and live acceptance are tracked separately; code alone is not proof of production enablement.

## 1. Authority and ownership

Testagram uses three cooperating layers with clear authority boundaries:

- **Blogger — each member's own publishing destination and durable content/media origin.** Every member publishes through their own connected Blogger blog. Blog ID, writable role, linked Google identity and post ownership are verified per member. No central Testagram Blogger account is substituted.
- **Cloudflare — canonical product control plane and durable ledger.** Main Worker/Pages and D1 own Testagram identity, authentication, authorization, connected-blog ownership, canonical social records, feed eligibility, moderation, privacy, ranking, idempotency and reconciliation state. D1 stores metadata and bounded job/receipt state, never video bytes.
- **Instabox VPS — constrained hybrid publishing relay plus bounded video metadata ingestion.** It accepts only signed Main-originated Blogger publish requests, forwards one request to the exact member-owned blog, performs a complete operation-key preflight, and returns a minimal result. Publish tokens and post bodies are memory-only and are never written to the spool. Its separate video lane stages short-lived public feed metadata. It is not a second identity authority, general product API, database mirror, permanent media origin, playback proxy or unrestricted reverse proxy.

Both publishing routes are active and independently usable:
- Route 1 (hybrid): Main/Cloudflare authenticates the member and verifies ownership, then sends a signed, bounded request through Instabox to that member's Blogger blog.
- Route 2 (direct): the member's browser obtains a short-lived Google Blogger access token, verifies the linked Google subject, and calls the Blogger API directly. The Blogger write/read request does not pass through Cloudflare or Instabox.

The VPS is not required for login, ordinary feed reads, inbound federation or playback. If the hybrid route is unavailable or locally rate-limited before contacting Blogger, the client can use Route 2 with the same operation key. A Blogger-provider quota/rate limit is shared by both routes and cannot be bypassed by changing transport. Existing verified feed content remains available if either publishing route is unavailable.

## 2. Active-active Blogger publishing routes

### Route 1 — Cloudflare + Instabox + Blogger

Main Worker configuration for this route is separate from metadata ingestion:
- BLOGGER_PUBLISH_RELAY_ENABLED=true (explicit VPS opt-in; keep false/unset until the dedicated secrets and Main bindings are configured)
- BLOGGER_PUBLISH_VPS_URL=https://ingest.blueski.top
- BLOGGER_PUBLISH_ACCESS_CLIENT_ID
- BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET
- BLOGGER_PUBLISH_HMAC_KEY (minimum 32 bytes)

The last three are dedicated secret values and must not be copied from VIDEO_INGEST_*, D1_JOURNAL_* or Federation configuration. Configure matching protected environment values/files on the VPS and a separately scoped Cloudflare Access service token for POST /v1/publish. No secret creation or production configuration is implied by this source change.


1. The client submits a post to Main with a stable Idempotency-Key. Main authenticates the Testagram session, checks general-audience policy, verifies the selected connected blog is owned by the member with ADMIN/AUTHOR rights, validates every attached media reference, and reserves the D1 publish_requests row.
2. Main obtains the short-lived Blogger access token from the member's encrypted grant. It sends one bounded JSON request to the private Instabox /v1/publish endpoint using the separate BLOGGER_PUBLISH_ACCESS_CLIENT_ID / BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET pair and BLOGGER_PUBLISH_HMAC_KEY over method, path, timestamp, nonce and exact body digest. These credentials are distinct from VIDEO_INGEST_*, D1_JOURNAL_* and Federation credentials.
3. Instabox validates Access, signature, timestamp, one-use nonce, numeric blog ID, operation key, payload size and metadata. It does not accept a user-supplied destination URL.
4. Instabox scans Blogger's paginated post list for customMetaData.blueskiPublishKey. If exactly one matching post exists, it returns that post as a reconciled duplicate. If multiple matches exist, it fails closed. If the complete scan finds none, it makes one Blogger insert and never blindly retries an ambiguous result.
5. Instabox returns a minimal post ID/URL/status. Main validates the response, persists the receipt and canonical ownership/index rows in D1, and invalidates feed caches. The VPS never writes to D1 or stores the token/post body on disk.

### Route 2 — direct Blogger

1. The browser requests a short-lived Blogger OAuth access token through Google Identity Services.
2. Before a write, it verifies the Google sub, verified email and address against the canonical linked Google identity supplied by Main. The access token stays in memory only.
3. The browser calls Blogger directly. It writes the same blueskiPublishKey into Blogger customMetaData and performs a complete paginated duplicate preflight before an insert. An incomplete scan or multiple matching posts fails closed.
4. The client submits a minimal direct receipt (blog ID, post ID and shared operation key) to Main. Main re-fetches the exact Blogger post using the member's server-held grant, verifies connected-blog ownership, provider identity, publication state and the matching custom metadata key, then atomically commits the D1 publication receipt, canonical owner mapping, public post index and feed revision. Feed caches are invalidated after commit. WebSub and scheduled reconciliation remain recovery paths if the client receipt call is interrupted. The client merges direct results by immutable (blogId, postId) and normalized canonical URL under the existing privacy, follow, block, moderation and ranking rules.

### Active-active and failure semantics

- Both routes remain configured, monitored and usable at the same time; direct Blogger is not a dormant manual fallback. Different operations can use either route concurrently.
- To prevent a same-operation race, a client first attempts Route 1 for supported posts. Route 2 is invoked automatically only when Main reports a definitive pre-provider hybrid admission/routing failure. The exact same operation key is retained. An ambiguous hybrid outcome is never raced by a second insert; it must be reconciled first.
- A Blogger provider 429/quota response is not treated as a VPS-only failure: both routes use the same Google/Blogger provider quota, so switching transports may not restore capacity. Respect Retry-After/backoff and retain the operation key.
- The D1 publication ledger, Blogger custom metadata key and canonical (blogId, postId) identity are the shared reconciliation signals. Blogger does not enforce a unique idempotency key, so no design may claim mathematical exactly-once delivery under every distributed race or external publisher.
- The direct route currently covers published text/link posts. Drafts, media upload, media-draft finalization and other specialized workflows remain on the supported hybrid/server-mediated path until equivalent direct-route validation is implemented. This boundary must be visible to the client and never silently drop media.
- Health telemetry must distinguish hybrid admission throttling, VPS/Access unavailability, Blogger provider throttling, unknown provider outcome, successful hybrid publication, successful direct publication and duplicate reconciliation. Never expose access tokens, HMAC values, post bodies or private blog data in telemetry.

## 3. Separate optional ActivityPub egress lane

This lane is not a video-ingestion dependency and is not a second federation runtime:

1. Main claims the durable outbound delivery row in D1 and creates a unique lease/fencing token.
2. Main offers Instabox only opaque job metadata. It does not send the ActivityPub body, remote inbox URL, actor/private key, member data, Blogger credentials or media bytes in the offer.
3. Instabox authenticates the offer, enforces replay protection, TTL and capacity bounds, then retrieves a one-use execution envelope from Main bound to that job, delivery, attempt and lease. The envelope exists only in relay memory.
4. Instabox posts the exact Main-authorized, already-signed ActivityPub request to the remote inbox and reports the result through a signed acknowledgment.
5. Main verifies and durably commits the acknowledgment under the same fencing token before the VPS deletes its temporary record. Relay acceptance alone is never delivery success.
6. If the relay is unavailable before acceptance, Main sends directly. If acceptance is ambiguous, Main reconciles the same lease/idempotency key and does not race a second POST. The VPS cannot choose destinations, sign as a local actor, or change the activity.

The ActivityPub relay is optional and must remain fail-open to Main's direct dispatcher. It must never be used for inbound inbox traffic, WebFinger, actor documents, follows, local feed reads or playback. Blogger publishing uses the separate, narrow /v1/publish relay contract. No production relay activation is implied by source code or this contract; activation requires verified configuration, lease migrations, Main/VPS integration tests and real remote-instance delivery evidence.

## 4. Video data path

1. A member connects a Blogger account and selects one or more blogs. Main verifies Google identity, Blogger authorization, blog ownership/writable role and stable blog ID.
2. Main schedules a bounded discovery job. The VPS may fetch Blogger public feed/API metadata for that exact connected blog, subject to the member's consent, rate limits and source allowlist. It must not enumerate unrelated blogs or use a shared Blogger credential.
3. The VPS normalizes only metadata: source blog/post IDs, canonical post URL, title/caption, publication/update time, author attribution, public visibility, Blogger video marker/player URL/direct media URL, declared MIME and stable fingerprint. It does not download existing Blogger video binaries for feed discovery.
4. Main independently validates the returned source against the member's connected blog and the exact Blogger post. Main applies public-visibility, media-host, MIME/classification, ownership, deletion and moderation checks before writing or updating D1.
5. Main's public video inventory is the only feed source for Testagram clients. Pagination uses stable cursors/order keys; duplicate feed scans are idempotent. Web and Android play verified Blogger media directly, preserving HTTP Range for direct media or using Blogger's native player for opaque `video.g?token=` URLs.
6. A video becomes visible only after exact post/media reconciliation. A discovery candidate, VPS response or queued job is never itself proof of a valid video.

### Binary staging rule

The current supported Blogger video workflow uses Blogger's native editor. The VPS therefore **does not stage, transcode, proxy or re-host existing Blogger video bytes**. Temporary VPS storage is for bounded metadata manifests, job payloads, checksums and diagnostic state only.

A future member-initiated binary spool may be enabled only after a supported, documented Blogger upload destination exists for that exact member-owned blog. Until then, video bytes go directly through Blogger's supported native editor workflow. Never invent an undocumented Blogger binary-upload endpoint, use browser-cookie replay, or store an upload on the VPS without a verified path to that member's Blogger origin.

## 5. Temporary storage and automatic reclamation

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

## 6. VPS request security

- Main-to-VPS requests use HTTPS and a dedicated service credential, preferably HMAC-SHA256 over method, canonical path, timestamp, nonce and SHA-256 body digest. Keep the key in Cloudflare secrets and the VPS secret store; never in source, README, Actions logs or client code.
- Reject stale timestamps, reused nonces, invalid signatures, unexpected content types, oversized bodies and unknown job IDs. Use constant-time MAC comparison.
- Main scopes each publish request to the authenticated member and a connected Blogger blog with ADMIN/AUTHOR rights before dispatch. The VPS accepts only a numeric blog ID, bounded post payload and operation key in a signed request; it cannot authenticate members or choose/override the owner/blog binding.
- The video-ingestion endpoint returns metadata only; Main re-fetches and independently verifies critical provider facts before feed promotion. The separate publish endpoint returns only a minimal Blogger receipt; Main persists the canonical owner/blog/post receipt in D1 and never trusts the VPS to decide ownership.
- Outbound fetches are HTTPS-only, redirect-disabled, time-limited, response-size-capped and constrained to approved Blogger/Google feed hosts. Reject IP literals, credentials, nonstandard ports, local/reserved destinations and any host not on the allowlist.
- Do not expose an unauthenticated public upload endpoint, shell, admin panel, database port, object-store API or arbitrary URL-fetch endpoint.
- No remote code execution, Docker builds, AI inference, HLS/DASH packaging, transcoding, video byte relay, or general-purpose reverse proxy on the VPS.

## 7. Resource envelope and free-tier behavior

Do not assume a free-tier plan is sufficient from its label. Record the provider's actual CPU, RAM, disk, inode, bandwidth, egress, idle-sleep, process and runtime limits before enabling the worker. Start with one worker and one concurrent metadata job. Use measured limits, not aspirational estimates.

Operational controls:
- CPU: stop admission if 15-minute usage remains above 70%; resume only after recovery.
- RAM: retain at least 25% headroom; stop optional work at 80% used and stop the worker at 90% or on OOM.
- Disk/inodes: enforce the hard spool quota and high-water rules above; do not rely on cleanup alone.
- Network: cap requests, bytes, per-host concurrency and daily egress; persist Blogger ETag/Last-Modified validators in D1 and send conditional requests so unchanged feeds return HTTP 304 without repeated feed transfer.
- Retries: exponential backoff with jitter, bounded attempts and dead-letter status in D1; never retry storms.
- Sleep policy: respect provider idle pauses and execution limits. No keep-alive pings, fake traffic or wake loops to defeat free-tier terms.
- Backpressure: Cloudflare remains available when VPS is unavailable. Hybrid publishing is marked unavailable/unknown according to whether a request could have reached Blogger; the direct Blogger route remains independently available after a definitive pre-provider hybrid failure. Discovery freshness may degrade; content already verified in D1 and Blogger playback remain available.
- Observability: report queue age/depth, admitted/rejected jobs, spool bytes/inodes, TTL deletions, oldest file age, CPU/RAM/disk, egress, error classes and provider pause state.

This design bounds Testagram's use of the VPS; it cannot guarantee that an external provider will keep a free tier free forever or never change its quotas/terms. If the provider's policy prohibits this workload, disable the VPS lane and run metadata discovery in an approved Cloudflare/GitHub-hosted path instead.

## 8. Federation is separate from the VPS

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

## 9. Required acceptance tests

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
