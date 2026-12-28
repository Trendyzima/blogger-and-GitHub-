# InstaBox idle-aware video ingestion lifecycle

## Operating model

The InstaBox machine is optional, on-demand compute. It is not expected to remain running for two hours or any fixed wall-clock duration. The provider may pause it after its configured idle interval. Blueski must not send keep-alive traffic, fake work, or periodic wake requests to defeat that behavior.

D1 remains the durable job queue and source of truth. Blogger remains the member-owned publishing and permanent video-media origin. The VPS only performs bounded public Blogger feed metadata discovery and temporary manifest staging.

## Normal job cycle

1. Main's existing five-minute scheduled Worker tick selects one eligible connected public Blogger blog using D1 ownership, role, privacy, lease and cooldown checks.
2. Main claims the job in D1 before contacting the optional worker. The job identity and lease survive VPS sleep or restart.
3. Main probes the private worker readiness endpoint.
4. If ready, Main submits one bounded metadata-only job. It validates the returned manifest, independently re-fetches the exact Blogger post using the member's own Blogger grant, writes eligible candidates to D1, then acknowledges the manifest. The VPS deletes the manifest after the durable D1 acknowledgment.
5. If the VPS is unavailable, Main releases the short job lease and records one bounded wake request in Main's D1 `rate_limits` wake slot. The backend repository's own five-minute scheduled workflow polls a metadata-only Main endpoint; no cross-repository GitHub token, `repository_dispatch` event or member data is required.
6. The backend GitHub Actions workflow polls Main's D1 wake slot and uses its protected `INSTABOX_API_KEY` secret to inspect the named machine. When provider metadata confirms automatic idle pause and no cooldown is active, it sends a harmless authenticated `POST /v1/machines/{id}/exec` command (`argv: [\"true\"]`). InstaBox documents that the next command automatically resumes an idle-paused machine. After readiness, the same scheduled workflow checks the isolated worker and tunnel; if either is missing or unhealthy, it provisions only those two Compose services from pinned images and protected secret files, then verifies the private Access route. It does not call an undocumented `/wake` endpoint, reset the maximum-runtime allowance, or touch unrelated containers.
7. Main retries the due D1 job on its next scheduled tick. The backend workflow never receives job data; it only wakes the machine and, when required, provisions the isolated worker/tunnel stack. If wake, provisioning or route verification fails, D1 retains the retry state and Main continues to serve existing content.

## Rate and failure controls

- D1 limits wake queue admission to one request per 15-minute window, including overlapping scheduled invocations. The backend poller acknowledges completion with the existing `VIDEO_INGEST_HMAC_KEY`; an unacknowledged request remains eligible for retry.
- A job whose worker is asleep is retried after five minutes while a wake is in flight. Other errors retain the existing exponential backoff.
- GitHub workflow concurrency serializes machine lifecycle operations. Main's D1 wake slot is rate-limited and deduplicated. The no-op `exec` call is only sent when there is no active machine operation; an existing provider operation is inspected and awaited rather than duplicated.
- A manual/operator pause without the provider's automatic-idle marker is never overridden.
- The wake queue uses a read-only metadata poll and a timestamped HMAC acknowledgment signed with the existing video-ingest key. No GitHub PAT or repository-dispatch permission is needed; the Instabox API key remains backend-only.
- If GitHub Actions, the provider API, the machine, the private tunnel or the worker is unavailable, the ingestion lane defers. Existing D1 catalogue entries, normal Blogger sync, publishing, federation and playback remain available.

## Capacity and storage

The VPS runs one metadata-only worker, one concurrent Blogger feed fetch, with the existing 10 MiB / 100-manifest default spool, 256 KiB manifest ceiling and four-hour maximum TTL. Successful D1 acknowledgment deletes a manifest immediately. Startup, admission and periodic cleanup remove expired data. No video bytes, OAuth tokens, cookies, private posts or permanent media are stored on the VPS.

The provider's live `autoSuspendAfterSeconds` and `maxRunMinutes` values are read from machine metadata; neither is hardcoded. They are different controls: the free plan pauses after 30 minutes idle (`autoSuspendAfterSeconds=1800`), while its maximum continuous run starts at 120 minutes and can grow with use up to 480 minutes. Therefore a repeatable two-hour stop may be a max-run pause rather than an idle pause. Inspect `runStartedAt`, `maxRunMinutes`, `autoSuspendedAt`, `cooldownUntil` and `cooldownReason` together before classifying it. A max-run cooldown is respected; the worker waits for a later scheduled job instead of trying to defeat the provider's limit. The architecture works with either pause trigger because it treats automatic pause as normal.

## Provisioning credentials and private network

The three components have distinct trust boundaries:

- Blogger: each member's own OAuth grant and blog remain the source of permanent posts and video bytes.
- Cloudflare: Main Worker, D1, durable job/manifest-candidate state, public feed indexing, access policy and the private hostname `ingest.blueski.top`.
- InstaBox: one isolated metadata worker and a short-lived local spool; it has no production database, user account store or public listener.

The private tunnel must terminate at `http://video-feed-ingest:8788` inside the Compose network and expose only `ingest.blueski.top`. The VPS worker must not publish port 8788 publicly. Cloudflare Access service-token authentication and the independent HMAC signature are both required.

The same randomly generated `VIDEO_INGEST_HMAC_KEY` (at least 32 bytes) must be installed as the Main Worker secret and the VPS protected key file. Main's four `VIDEO_INGEST_*` values must be installed together; partial configuration is rejected. `VIDEO_INGEST_HMAC_KEY` also signs the backend's idempotent wake acknowledgment to Main's D1 queue. The backend Actions secret `INSTABOX_API_KEY` remains separate and is never exposed to Main. No GitHub dispatch PAT is installed in Main.

The backend workflow polls `GET /api/internal/instabox/wake/pending` every five minutes. After the wake and private route verification succeed, it posts a signed acknowledgment to `POST /api/internal/instabox/wake/ack`. The Main secret-preparation helper stages only the existing VPS ingest URL, HMAC key and Cloudflare Access credentials; it no longer stages a GitHub dispatch token.

The event-driven workflow treats a successful machine wake as only the first stage. It provisions the private tunnel token, matching HMAC key file, immutable worker image and Compose services when needed, then requires both local `/readyz` and the external Cloudflare Access `/readyz` route to pass before Main's retry can admit work.

## Required production acceptance

Before calling the lifecycle production-ready, verify:

- Main's D1 wake slot is polled by the backend workflow without a cross-repository PAT, and the backend acknowledges completion with a valid HMAC.
- The backend repository has the protected `INSTABOX_API_KEY` Actions secret and the correct machine-name variable.
- A controlled due-job test causes exactly one wake event, the harmless `exec` returns exit code zero, and the machine reports running plus runtime ready.
- Main's next tick completes one metadata job, D1 candidate admission succeeds, exact Blogger ownership is rechecked, and the manifest is acknowledged and removed.
- A second idle pause repeats the same event-driven wake path without manual intervention.
- Manual pause, provider cooldown, API auth failure, wake-queue poll failure, wake timeout and worker readiness failure all defer safely without touching unrelated containers or persistent data.

No keep-alive watchdog is part of this design. The scheduled Main Worker is the job scheduler, not a VPS monitor: it requests a wake only when a real eligible job is due.
