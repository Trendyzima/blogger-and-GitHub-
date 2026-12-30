# Testagram ActivityPub runtime

## Canonical production identity

- Public website and canonical Fediverse handle domain: `https://blueski.top`.
- Canonical handle format: `@username@blueski.top` / `acct:username@blueski.top`.
- Federation API, WebFinger handler, actor documents, inbox/outbox and shared inbox: `https://api.blueski.top`.
- Stable actor IDs: `https://api.blueski.top/ap/actors/{immutable-user-id}`.
- `www.blueski.top` is a website alias only; it is not a second canonical handle domain.
- No other legacy product domain is a valid production identity or publishing target.

The Cloudflare Main Worker and D1 database in this repository are the sole product and federation runtime. The `federation` repository is a pinned protocol library and conformance suite. `actions-rank` remains GitHub-Actions-only orchestration and contract validation.

## Three-layer platform boundary

Blogger is each member's publishing and durable public media origin. Cloudflare Main Worker/Pages and D1 own identity, authorization, connected-blog ownership, canonical post/video metadata, moderation, pagination, federation endpoints, keys, inbox/outbox state and durable delivery jobs. The optional Instabox VPS is primarily a short-lived Blogger video-feed metadata discovery/injection layer and may additionally act as a disposable outbound ActivityPub egress executor under the strict contract in the federation repository's `docs/OPTIONAL_INSTABOX_RELAY_ARCHITECTURE.md`. It is not a federation node and must never host WebFinger, actors, inboxes/outboxes, signing keys, remote actor registries, follower graphs or durable federation state. Any VPS relay ledger is metadata-only, bounded to 15 minutes/256 records/64 MiB, FIFO-evicted and deleted after Main durably acknowledges remote delivery. ActivityPub request bodies, inbox URLs, private keys, credentials and media are never persisted on Instabox.

Federation must remain operational when the VPS is sleeping, unavailable, full or disabled: Main's D1 outbox and direct ActivityPub dispatcher remain active and authoritative. The VPS is not on the request path for local publishing, login, feed reads, remote follow operations, inbound ActivityPub requests or playback.

## Public WebFinger route ownership gate

- The canonical public discovery routes are owned by the Main Cloudflare Worker: `blueski.top/.well-known/webfinger*` and `blueski.top/.well-known/nodeinfo*`. The API-host custom domain remains `api.blueski.top`; the website root remains served by GitHub Pages.
- The Worker deployment preflight reads the current Cloudflare route table and refuses to replace either canonical discovery route when another Worker owns it. It does not silently take over an unrelated route.
- After deployment, the release gate verifies that both apex discovery routes are attached to the intended `flixnet-api` Worker. A missing or differently owned route fails acceptance.
- The read-only federation smoke probes the canonical apex WebFinger and NodeInfo endpoints, while the separate Worker tests verify the API-host endpoints and privacy-safe unknown-account behavior.
- These checks protect route ownership and rollout order; a source merge or successful CI run does not establish that the Cloudflare routes have been changed in production.

## WebFinger and actor identity

- `GET /.well-known/webfinger` resolves only enabled, public local profiles.
- The JRD `subject` preserves the requested canonical handle host: `acct:alice@blueski.top`.
- WebFinger maps the mutable username to the immutable actor ID on `api.blueski.top`.
- Actor IDs must not be based on Blogger blog IDs or mutable usernames.
- Actor documents expose only the public key and public profile fields.
- Each enabled account's private signing key remains encrypted using the existing Worker encryption root and is never returned by an API.
- New accounts are federation-disabled by default; members explicitly opt in. Private profiles cannot be publicly federated.

## Implemented runtime surface

- Public WebFinger discovery and ActivityPub actor documents.
- Followers, following, outbox and shared/actor inbox routes.
- Member opt-in, follow requests, remote follows and Undo, and per-member remote actor blocks.
- Explicit publication and unpublication of eligible member-owned Blogger posts.
- Authenticated remote feed, Like, Announce and Undo interactions.
- Inbound Create, Update, Follow, Undo, Delete and supported conversation activities.
- D1-backed activity deduplication, durable outbound delivery, retries, dead-letter handling and per-domain delivery budgets.
- Moderation, blocks, privacy changes and deletion/revocation take precedence over remote content visibility.
- Authenticated instance discovery supports live metadata checks for explicit public HTTPS domains exposing the supported Mastodon instance or NodeInfo endpoints. The 15 known instances are starter suggestions, not a server allowlist. Validated peer domains are capped at 15 suggestions per checked instance; they are never recursively crawled or auto-followed.

## Instance discovery and feed injection

- The 15 curated Fediverse instances are a starter shortlist only. A signed-in member can explicitly check another valid public HTTPS instance when it exposes supported instance or NodeInfo metadata. Checks are authenticated, per-member rate-limited and bounded; unsupported metadata endpoints return a clear failure rather than a false reachability result.
- Each checked instance may contribute at most 15 validated peer-domain suggestions. Peer domains are suggestions only: they are not fetched recursively, and Blueski never follows an account or creates a local member automatically. A member explicitly selects a peer before its metadata is checked.
- Instance discovery and post ingestion are separate. Remote posts enter the shared feed through signed ActivityPub inbox delivery for remote actors followed by Blueski members, with replay-safe persistence and the existing public-visibility, moderation, block and deletion guards. The shared Latest feed can surface public posts from actors followed by Blueski members; Following remains personalized to the current member.
- A server appearing in the directory does not subscribe Blueski to that server's entire public timeline. There is no unrestricted public-firehose crawler. To see posts from a server, a member must follow remote actors there and their server must deliver eligible activities through ActivityPub.

## Comment ownership and attribution

- Federation does not expose comment insertion into a member's canonical Blogger comment store. Blogger comments remain owned by the member's Blogger blog and its native publishing/comment controls.
- Local Testagram replies remain Testagram-owned social conversation records. When the author has enabled federation, the reply is exported as an ActivityPub Note attributed to that replying member's immutable actor; it is not written as a Blogger blog-owner comment.
- Federation does not support a custom author or author impersonation. The authenticated local member identity is derived server-side from the session and actor mapping; clients cannot choose or override the ActivityPub author.
- Remote replies are stored as remote ActivityPub objects and displayed as attributed remote conversation entries. They are not inserted into Blogger comments or rewritten as local member-authored content.

## Existing media interoperability

- **Existing Mastodon instance media lifecycle (origin-hosted only):** attachments remain hosted by their originating instance and are rendered only through validated origin URLs. Remote binary import, mirroring and re-hosting are disabled; rights confirmation does not enable them.
- **Blogger-native video player URLs are exported as HTML links:** opaque native player URLs remain canonical links in ActivityPub HTML and are not rewritten into guessed direct-file URLs.

## Security and delivery invariants

- Verify inbound HTTP signatures and body digests against the key owned by the authenticated actor; enforce freshness, payload bounds, replay protection and idempotency.
- Fetch actor documents and remote resources with strict HTTPS, redirect, timeout, response-size and destination controls. Hostname checks alone do not prove connection-time DNS/IP safety; every untrusted outbound host also requires A/AAAA preflight and a connection-time egress guard.
- Sanitize remote HTML; never render remote markup as trusted application HTML.
- Public Notes are accepted only from eligible followed actors or valid replies to local federated content.
- Private, followers-only, deleted, blocked, suspended or moderated content is never promoted to public discovery.
- Durable D1 delivery jobs use bounded concurrency, per-domain rate budgets, exponential backoff with jitter and terminal dead-letter state. Remote failures never block local Blogger publishing.
- Remote media bytes are never imported, mirrored, cached or re-hosted. Only bounded metadata and validated canonical origin URLs are stored; source deletion, moderation and actor blocks prevent later display. Media is not fetched or embedded automatically. A member must explicitly choose to load or open an origin-hosted attachment, which may expose their network address to that origin.
- Disable/revoke federation by stopping new exports, queuing required Delete/Undo activities, and draining only those revocations.

## Release acceptance — evidence required

Do not describe federation as production-perfect or generally available until all of these have current evidence:

1. Cloudflare confirms the `blueski.top` Pages website and `api.blueski.top` Worker custom domain and routes are owned by the intended deployments.
2. Public WebFinger at `https://blueski.top/.well-known/webfinger` returns valid JRD for an enabled public test account; unknown/private accounts return privacy-safe errors.
3. Actor, inbox, outbox, followers, following and shared-inbox routes return correct ActivityPub content types and methods.
4. Real Mastodon/Misskey-compatible tests pass Follow/Accept/Undo, Create/Update/Delete, replies, Like/Announce/Undo, blocks, privacy revocation and username changes.
5. Inbound signature, digest, replay, actor ownership, SSRF and DNS-rebinding defenses pass independent tests.
6. Delivery queues recover abandoned leases, obey per-domain budgets, retry transient failures and dead-letter permanent failures without duplicate publication.
7. Federation continues while the VPS worker is deliberately stopped or unavailable.

Source tests and successful GitHub Actions runs are necessary but do not prove live route ownership, deployed behavior or real-server interoperability. Ordinary source merges do not by themselves deploy the Cloudflare Worker or mutate D1.

## Optional Instabox outbound relay

The Instabox relay is an optional outbound ActivityPub egress executor, not a Mastodon node and not an authority for federation state. Main/D1 remains authoritative for actor identities, keys, outbox records, recipient inboxes, delivery state, retries and revocations. Main signs every ActivityPub request; the VPS never receives a private signing key.

Main may offer a metadata-only job to the existing private ingest.blueski.top origin. Each offer is bound to a random 256-bit D1 fencing token and a 90-second lease. The offer contains only opaque job/delivery IDs, activity ID, idempotency key, token, timestamps and attempt number. It contains no inbox URL, ActivityPub body, actor data, private key or media. The VPS spool is separate from Blogger video staging and is capped at 15 minutes, 256 records and 64 MiB with FIFO eviction.

After accepting an offer, the relay obtains a one-use/lease-bound execution envelope from api.blueski.top. Main rechecks the current account privacy and enabled state, signs the request with its own key, and returns the inbox, body, legacy HTTP Signature headers and RFC9421 fallback headers transiently. The VPS validates the D1 fencing token and HTTPS destination at connection time, blocks private/reserved addresses and redirects, tries the legacy signature first, and retries once with RFC9421 only after HTTP 400/401.

Before the remote POST, the VPS durably marks delivery as started. It then persists only the minimal outcome before acknowledging Main. A failed Main acknowledgment is retried without repeating the remote POST. If the process restarts in the ambiguous window, it reports retry rather than issuing a second POST. The VPS deletes the spool entry only after Main confirms durable D1 acknowledgment.

If Instabox is asleep, unavailable, rejects an offer, or its 90-second lease expires, Main's dispatcher reclaims the D1 row and delivers directly. Ambiguous offer timeouts remain fenced until lease expiry; they never trigger a racing direct POST. The relay is disabled by default and must remain disabled until the Main routes, additive D1 lease/nonce migrations, dedicated credentials and real compatibility checks are verified. No DNS change or account migration is part of this relay.


## Live remote-ingestion acceptance

The manually dispatched, read-only federation smoke verifies public WebFinger and NodeInfo interoperability, canonical actor metadata where the remote instance permits unsigned actor reads, and rejection of unsigned inbound ActivityPub POSTs. When the dedicated `TESTAGRAM_FEDERATION_SMOKE_TOKEN`, `TESTAGRAM_FEDERATION_SMOKE_REMOTE_POST_ID`, and `TESTAGRAM_FEDERATION_SMOKE_REMOTE_ACTOR_URL` values are configured, it also performs an authenticated GET against `/api/federation/discovery` and requires the pre-existing remote post to appear with its canonical actor and HTTPS object URL.

That optional assertion proves an already-ingested remote object is visible to the configured follower. It does not create a follow, publish a post, write D1, or mutate routes. It is skipped when the dedicated smoke identity and expected remote post are not configured; therefore a skipped smoke is not evidence of live remote-post ingestion.

### Outbound destination enforcement

User-selected instance, actor, and NodeInfo URLs pass the canonical safeRemoteUrl guard before any request. It rejects URL credentials, non-HTTPS destinations, non-standard ports, all literal IP addresses (including public IPv4 and IPv6), and special-use hostnames (including .localhost, .local, .internal, .test, .invalid, .example, and .onion). Before untrusted fetches, resolveRemoteHostPublicly checks every DNS A/AAAA answer through the fixed Cloudflare DNS-over-HTTPS resolver and fails closed on any private, reserved, documentation-only or malformed address. Redirects are not followed; NodeInfo links are accepted only when they remain on the selected instance origin.

The deployed Cloudflare Workers global fetch() runtime independently enforces outbound IP protections after DNS resolution: private/reserved DNS destinations and internal Cloudflare address ranges are rejected at connection time. This platform egress enforcement closes the DNS-rebinding race between application preflight and the actual connection. The application does not claim socket-level IP pinning for arbitrary external hosts. Any change of outbound runtime or egress path must retain an explicit live DNS-to-private-address regression check.
