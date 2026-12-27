# Testagram ActivityPub runtime

## Canonical production identity

- Public website and canonical Fediverse handle domain: `https://blueski.top`.
- Canonical handle format: `@username@blueski.top` / `acct:username@blueski.top`.
- Federation API, WebFinger handler, actor documents, inbox/outbox and shared inbox: `https://api.blueski.top`.
- Stable actor IDs: `https://api.blueski.top/ap/actors/{immutable-user-id}`.
- `www.blueski.top` is a website alias only; it is not a second canonical handle domain.
- No other legacy product domain is a valid production identity or publishing target.

Main's Cloudflare Worker/D1 is the current product application runtime and current federation adapter. This is a transitional deployment fact, not the target federation architecture. The provider-neutral federation core and remote-activity state are intended to be owned by `Trendyzima/federation` and must run independently of Cloudflare. Cloudflare may provide edge routing, rate limits, safe metadata caching and optional payload-free wake signals; it must not be the federation authority or required durable source of truth. This independent runtime/storage cutover is not yet deployed or verified. `actions-rank` remains GitHub-Actions-only orchestration and contract validation.

## Three-layer platform boundary

Blogger is each member's publishing and durable public media origin. Main owns local identity, authorization, connected-blog ownership, canonical local post/video metadata, moderation and pagination. The current Worker/D1 still hosts ActivityPub endpoints, keys, inbox/outbox state and delivery jobs as a transitional adapter. The target provider-neutral federation core owns remote ActivityPub protocol execution and durable remote-activity state independently of Cloudflare. The optional Instabox VPS is restricted to short-lived Blogger video-feed metadata discovery/injection. It is not a federation node and must never host WebFinger, actors, inbox/outbox, signing keys, remote fetches, federation state or delivery queues.

Federation must remain operational when the VPS is sleeping, unavailable, full or disabled. The VPS is not on the request path for local publishing, login, feed reads, remote follow operations, ActivityPub delivery or playback.

## Public WebFinger route ownership gate

- The canonical public discovery routes currently terminate at the Main Cloudflare Worker as a transitional adapter: `api.blueski.top/.well-known/webfinger*` and `api.blueski.top/.well-known/nodeinfo*`. The target is for the independent federation core to own actor/WebFinger/inbox/outbox behavior behind `api.blueski.top`, with Cloudflare providing only edge routing/protection. The website root remains `https://blueski.top` and `www.blueski.top`.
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
- Current transitional D1-backed activity deduplication, outbound delivery, retries, dead-letter handling and per-domain delivery budgets. The target durable remote-activity store is provider-neutral and independent of Cloudflare.
- Moderation, blocks, privacy changes and deletion/revocation take precedence over remote content visibility.
- NodeInfo discovery is exposed by the Worker source; production availability must be verified against the currently deployed Worker rather than inferred from source or CI.

## Comment ownership and attribution

- Federation does not expose comment insertion into a member's canonical Blogger comment store. Blogger comments remain owned by the member's Blogger blog and its native publishing/comment controls.
- Local Testagram replies remain Testagram-owned social conversation records. When the author has enabled federation, the reply is exported as an ActivityPub Note attributed to that replying member's immutable actor; it is not written as a Blogger blog-owner comment.
- Federation does not support a custom author or author impersonation. The authenticated local member identity is derived server-side from the session and actor mapping; clients cannot choose or override the ActivityPub author.
- Remote replies are stored as remote ActivityPub objects and displayed as attributed remote conversation entries. They are not inserted into Blogger comments or rewritten as local member-authored content.

## Existing media interoperability

- **Existing Mastodon instance media lifecycle:** imported remote attachments remain origin-hosted until an explicit, rights-confirmed, supported Blogger destination workflow exists; source deletion, moderation and actor blocks must prevent later import or display.
- **Blogger-native video player URLs are exported as HTML links:** opaque native player URLs remain canonical links in ActivityPub HTML and are not rewritten into guessed direct-file URLs.

## Security and delivery invariants

- Verify inbound HTTP signatures and body digests against the key owned by the authenticated actor; enforce freshness, payload bounds, replay protection and idempotency.
- Fetch actor documents and remote resources with strict HTTPS, redirect, timeout, response-size and destination controls. Hostname checks alone do not prove connection-time DNS/IP safety; DNS-rebinding defenses require independent validation.
- Sanitize remote HTML; never render remote markup as trusted application HTML.
- Public Notes are accepted only from eligible followed actors or valid replies to local federated content.
- Private, followers-only, deleted, blocked, suspended or moderated content is never promoted to public discovery.
- The current D1 delivery adapter uses bounded concurrency, per-domain rate budgets, exponential backoff with jitter and terminal dead-letter state. These guarantees must move behind the provider-neutral federation store/transport contract; Cloudflare Queue is only an optional payload-free wake-up hint. Remote failures never block local Blogger publishing.
- Remote media is not fetched or embedded automatically. Import is allowed only after explicit redistribution-rights confirmation and a supported destination workflow.
- Disable/revoke federation by stopping new exports, queuing required Delete/Undo activities, and draining only those revocations.

## Release acceptance — evidence required

Do not describe federation as production-perfect or generally available until all of these have current evidence:

1. Cloudflare confirms the `blueski.top` Pages website and `api.blueski.top` Worker custom domain and routes are owned by the intended deployments.
2. Public WebFinger at `https://blueski.top/.well-known/webfinger` returns valid JRD for an enabled public test account; unknown/private accounts return privacy-safe errors.
3. Actor, inbox, outbox, followers, following and shared-inbox routes return correct ActivityPub content types and methods.
4. Real Mastodon/Misskey-compatible tests pass Follow/Accept/Undo, Create/Update/Delete, replies, Like/Announce/Undo, blocks, privacy revocation and username changes.
5. Inbound signature, digest, replay, actor ownership, SSRF and DNS-rebinding defenses pass independent tests.
6. Delivery queues recover abandoned leases, obey per-domain budgets, retry transient failures and dead-letter permanent failures without duplicate publication.
7. Federation continues while the VPS worker is deliberately stopped or unavailable, and the target federation core remains operable when Cloudflare Workers, Queues or D1 are unavailable.

Source tests and successful GitHub Actions runs are necessary but do not prove live route ownership, deployed behavior or real-server interoperability. Ordinary source merges do not by themselves deploy the Cloudflare Worker or mutate D1.
