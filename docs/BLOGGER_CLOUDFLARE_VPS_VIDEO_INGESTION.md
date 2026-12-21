# Blogger + Cloudflare + bounded VPS video-ingestion architecture

**Status:** the signed Main client, D1 lease/queue, candidate verification path and isolated Go worker are implemented in source. The VPS lane remains disabled until the Cloudflare Tunnel, Access service token, matching HMAC key and D1 migration are configured. Live host capacity and production acceptance are separate gates.

## 1. Authority and ownership

- **Blogger — member-owned publishing and durable video origin.** Each member publishes through their own connected Blogger blog. The connected blog ID, writable role, OAuth grant and post ownership are verified per member. There is no central Testagram publishing blog.
- **Cloudflare — authoritative product backend.** Main Worker/Pages and D1 own identity, authorization, connected-blog ownership, canonical social records, video metadata, feed eligibility, pagination, moderation, federation, durable job state and final public-feed promotion.
- **VPS — temporary video-feed metadata ingestion only.** The isolated Go worker reads public Blogger Atom feed metadata for one specified blog and stages a small manifest. It is not the product API, session authority, database, media origin, playback proxy, transcoder or federation server.

The VPS is optional. Login, publishing, ordinary Blogger sync, existing video feeds, playback and federation must continue when it is sleeping, full, stopped or unavailable.

## 2. End-to-end video ingestion path

1. Main selects at most one eligible member-connected blog per five-minute scheduled tick. D1 enforces a durable global ceiling of 6 jobs per hour and a 30-minute per-blog cooldown; the Go worker independently enforces a looser hard ceiling of 12/hour and 15 minutes per blog. The platform editorial blog is excluded.
2. Main creates/reuses a stable opaque job ID and sends only the numeric blog ID, job ID and persisted ETag/Last-Modified validators. No member ID, OAuth token, cookie, refresh token or private post is sent to the VPS.
3. The VPS fetches the fixed public Blogger Atom feed over HTTPS, with redirects rejected, bounded time/bytes and conditional requests. It returns at most 20 candidate post IDs and metadata; it never downloads video bytes.
4. Main accepts a candidate into D1 only if the exact post URL and post ID already match that member's current `blogger_post_owners` row and the connected blog/profile is still eligible. D1's candidate queue is metadata-only, capped at 500 pending rows, and expires after four hours.
5. Main acknowledges and deletes the VPS manifest only after the candidate metadata is durably queued in D1. If acknowledgment fails, Main retains the same job ID and retries idempotently. The VPS manifest itself expires within four hours regardless.
6. A separate Main verification batch processes up to 10 candidates for one blog per scheduled tick, with concurrency five and a five-second Blogger API timeout per request. It uses that member's own Blogger OAuth grant to fetch the exact post again and checks blog identity, current ownership, public blog/profile state, canonical URL/origin, LIVE status, publication timestamp and Blogger-native video classification.
7. Only after those checks can Main insert/update `blogger_public_posts.has_video=1`. A VPS candidate, manifest, queue row or feed response is never publication proof. Existing Main Blogger synchronization remains authoritative and repairs or removes stale entries independently.

If the D1 candidate queue reaches 500 pending rows, new VPS candidates are not admitted; Main acknowledges the metadata manifest and relies on ordinary Blogger synchronization to continue. This is deliberate backpressure, not a reason to enlarge the queue without measurement.

## 3. Temporary storage and reclamation

**VPS spool defaults**

- Maximum retention: four hours; delete immediately after Main's durable D1 candidate-queue acknowledgment.
- Maximum manifest: 256 KiB.
- Spool ceiling: 10 MiB and 100 files.
- One concurrent job.
- Cleanup at process startup, before admission, after job completion/failure, and every 15 minutes while awake.
- Atomic writes, checksum validation, directory mode 0700, file mode 0600, fail-closed quota admission.
- No video binaries, raw HTML body, private content, OAuth credentials, cookies, passwords, or request-body dumps.

**D1 candidate queue**

- Metadata only; no media bytes or credentials.
- Maximum 500 pending rows.
- Four-hour expiry; daily cleanup removes expired, private-profile and disconnected-blog candidates.
- Per-row lease and retry delay; failed Blogger verification is retried with backoff until expiry.
- Completed/rejected candidates are not promoted again; duplicate job delivery is idempotent.

Use a dedicated host spool directory on a filesystem with an actual byte and inode/project quota. The application quota is a second guard, not a substitute for a host quota. Keep at least 25% filesystem headroom. Never delete non-expired spool state to make room; reject/defer new work instead.

## 4. Security and transport

- Main endpoint is restricted in code to `https://ingest.blueski.top`; redirects and alternate hosts are rejected.
- Cloudflare Tunnel maps `ingest.blueski.top` to host loopback `http://127.0.0.1:8788`. Cloudflare Access permits only the Main Worker's service token. No public A/AAAA record points to the VPS and port 8788 is not publicly bound.
- Main-to-VPS requests require both Cloudflare Access service authentication and HMAC-SHA256 over method, canonical path, timestamp, nonce and SHA-256 body digest.
- The same 64-character random hexadecimal HMAC secret is stored as a Cloudflare Worker secret and in a host-side file mounted read-only into the worker container. Never put it in Git, Compose YAML, browser code, Actions logs or diagnostics.
- The Go worker accepts only a numeric Blogger blog ID and opaque job ID. Its feed origin is fixed to Blogger; callers cannot submit arbitrary URLs.
- Main independently checks the member ownership ledger before queueing and rechecks ownership/privacy/public status with Blogger before public promotion.
- The VPS has no PostgreSQL, OAuth refresh tokens, signing keys, ActivityPub endpoints, public media buckets, arbitrary URL fetch, shell/admin panel or video proxy.

## 5. Free-tier capacity and failure behavior

The worker container is intentionally small: 256 MiB RAM, 0.50 CPU, 32 PIDs, read-only root filesystem, no Linux capabilities, 16 MiB temporary filesystem, bounded JSON logs and loopback-only port mapping. Its image is built on GitHub-hosted runners and pulled by immutable digest; the VPS never builds the image.

Before enabling it, measure the actual provider's CPU, RAM, disk, inodes, bandwidth/egress, idle-pause, process and runtime limits. Monitor spool bytes/files, oldest manifest age, TTL deletions, queue depth, retries, CPU/RAM/disk, network and provider pause state. Stop admission before exhausting any resource; preserve OS headroom.

If the VPS sleeps, restarts, reaches quota or fails:
- Main retains D1's last verified video metadata and Blogger playback continues directly from Blogger.
- Existing feeds and federation remain available.
- New VPS discovery is deferred; ordinary Main Blogger synchronization continues.
- Retries are bounded and jittered; no keep-alive pings, fake traffic or wake loops are permitted.

This design bounds Testagram's use of the VPS. It cannot guarantee that an external provider will keep a free tier free forever or never change quotas, prices, availability or terms. If the provider prohibits this workload or its limits are inadequate, disable the VPS lane; do not bypass the provider's policy.

## 6. Federation is separate from the VPS

Federation is owned entirely by Main/Cloudflare. The canonical public handle domain is `blueski.top`; immutable actor IDs, inbox/outbox and API endpoints are on `api.blueski.top`. The apex Worker routes `/.well-known/webfinger*` and `/.well-known/nodeinfo*` to Main. The `www.blueski.top` hostname is a website alias, not a second canonical handle domain.

- Federation opt-in is explicit per member. Only eligible public objects are exported.
- WebFinger preserves the requested `acct:username@blueski.top` subject while resolving to the immutable actor ID on `api.blueski.top`.
- Main owns actors, inbox/outbox, follows, blocks, moderation, signing keys, activity persistence, delivery retries and dead-letter state.
- Inbound signatures, digests, freshness, replay protection, actor/object ownership and idempotency are enforced. Remote fetches must reject unsafe schemes, private/reserved destinations, redirects, credentials and oversized responses; DNS-rebinding defenses require explicit connection-time validation.
- Remote HTML is sanitized. Remote media is not automatically fetched or copied. Blogger video references are exported only after Main verifies the exact member-owned post and public visibility.
- Followers-only, private, encrypted, DM and private-community content is never exported as public Blogger URLs or public ActivityPub objects.
- The VPS is not a federation node and must be fully stoppable without affecting WebFinger, NodeInfo, actors, delivery or remote interoperability.

## 7. Acceptance and rollout gates

**Source/CI gates**
- Go race tests, vet, build, HMAC replay/timestamp/body-digest tests, bounded manifest parsing, TTL/quota tests and conditional ETag/Last-Modified tests.
- Main tests for endpoint allowlisting, Access headers, signed requests, response size, manifest identity/TTL, D1 global budget, candidate queue cap, ownership revalidation and acknowledgment ordering.
- D1 migration creates both `blogger_vps_video_ingest_state` and `blogger_vps_video_ingest_candidates`; release preflight checks both before enabling secrets.
- VPS worker image is non-root, read-only and built on GitHub-hosted runners; Compose contains only the ingestion worker.

**Live federation gates**
- Cloudflare confirms the Pages site on `blueski.top`, API Worker on `api.blueski.top`, and both apex discovery routes are attached to the intended Worker.
- Live WebFinger and NodeInfo discovery work on `blueski.top`; actor, inbox/outbox, followers/following and shared inbox work on `api.blueski.top`.
- Mastodon/Misskey-compatible Follow/Accept/Undo, Create/Update/Delete, replies, Like/Announce/Undo, blocks, privacy revocation, replay rejection, SSRF/DNS-rebinding defenses, retries and dead-letter tests pass.
- Stop the VPS and prove Blogger feeds, playback and federation continue.

**Production VPS gates**
- Read-only Instabox host inventory verifies actual services, resource allocation, disks, inodes, volumes, network exposure, provider terms and idle policy. GitHub source cannot establish live host state.
- Configure the Tunnel/Access service token and matching HMAC secret; apply the D1 migration before setting the four Main Worker secrets.
- Start with one allowlisted test blog, confirm candidate ownership and exact Blogger verification, observe spool cleanup and D1 expiry, then expand only after resource and offline-fallback checks pass.

Never prune, restart, redeploy or decommission the current Instabox machine until its live processes, volumes, databases, jobs, DNS consumers and backups have been inspected and reconciled. No destructive host operation is authorized by this source change.
