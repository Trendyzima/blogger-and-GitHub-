# Testagram Fediverse integration

## Canonical domain and ownership

Testagram's canonical public domain is `blueski.top`. The canonical Fediverse handle is `@username@blueski.top` (`acct:username@blueski.top`). The ActivityPub API and immutable actor IDs are hosted on `api.blueski.top`. The `www.blueski.top` hostname is a website alias, not a second handle domain.

The Cloudflare Worker in `Trendyzima/blogger-and-GitHub-` is the only production federation runtime. It owns identity mapping, WebFinger, actors, inbox/outbox, D1 persistence, signing keys, follows, moderation and outbound delivery. `Trendyzima/federation` supplies protocol primitives and conformance tests only; it is not a separately deployed service. `actions-rank` is GitHub-Actions-only orchestration.

Blogger remains the member-owned publishing and media origin. Cloudflare Main Worker + D1 remain the only identity, authorization, federation and durable delivery authority. Instabox has two strictly separate optional lanes: bounded Blogger video-feed metadata ingestion, and outbound ActivityPub egress execution when its relay contract is explicitly configured. The VPS is never on WebFinger, actor reads, inbound inbox, follow operations, local publishing, feed reads or playback. For outbound delivery it receives only an opaque leased job, retrieves a one-use execution envelope from Main, posts the already-signed ActivityPub request, and returns an acknowledgment. Main commits the acknowledgment under the same D1 lease before temporary relay state is deleted. If the relay is absent, unavailable, full or ambiguous, Main's direct dispatcher and durable D1 outbox remain authoritative; ambiguous acceptance is reconciled without racing a duplicate POST.

## Product and privacy rules

1. Federation is disabled until a member explicitly opts in. Existing accounts are not silently federated.
2. Private profiles and private/followers-only posts are never publicly exported.
3. Only posts owned by the member in the connected-Blogger ownership ledger, confirmed live and public by Blogger, may be explicitly published.
4. Username changes preserve the immutable actor ID; Blogger blog IDs never become federation identities.
5. Blocks, suspension, moderation, deletion and privacy changes override remote visibility and queue the appropriate Undo/Delete revocations.
6. Remote HTML is sanitized and never rendered as trusted markup. Remote media is not automatically fetched or copied.
7. Inbound activities require actor-owned HTTP signatures, valid digests, freshness checks, replay protection, payload bounds and idempotent persistence.
8. Outbound delivery is durable, deduplicated and rate-limited per remote domain, with bounded exponential backoff and dead-letter handling.
9. Remote-server failures never block local Blogger publishing or local social feeds.
10. No artificial likes, follows, boosts, replies or fabricated popularity are generated.

## Required endpoints

- `GET /.well-known/webfinger` — public discovery for enabled public profiles.
- `GET /ap/actors/{immutable-user-id}` — actor document.
- `GET /ap/actors/{id}/followers` and `following` — relationship collections.
- `GET /ap/actors/{id}/outbox` — explicitly shared public objects.
- `POST /inbox` and actor inbox — authenticated inbound activities.
- `GET/POST /api/federation/settings` — opt-in and follow-request preferences.
- `POST/DELETE /api/federation/follow` — follow and Undo.
- Follow-request review, remote actor block/unblock, explicit publish/unpublish, authenticated remote feed and Like/Announce/Undo APIs.

## Production acceptance gates

Do not claim live federation is complete based only on source inspection or CI. Verify the current Cloudflare configuration and live behavior:

1. Confirm the Pages website on `blueski.top`, API Worker on `api.blueski.top`, DNS, TLS and Worker route ownership.
2. Query public WebFinger on `blueski.top` for an enabled public account and verify the JRD subject, actor link and content type. Unknown and private accounts must fail safely.
3. Verify actor documents, inbox/outbox, followers/following, shared inbox, NodeInfo and HTTP method/content-type behavior.
4. Run real-server interoperability with Mastodon/Misskey-compatible instances for Follow/Accept/Undo, Create/Update/Delete, replies, Like/Announce/Undo, blocks and account privacy revocation.
5. Independently validate outbound DNS/IP restrictions against rebinding, redirects, private/reserved IPs and malicious actor documents.
6. Verify durable delivery lease recovery, idempotency, retry jitter, per-domain limits, dead-letter visibility and revocation priority.
7. Stop the VPS ingestion worker during the test and prove all federation operations continue normally.

A successful unit test or GitHub Actions run is not proof of production route ownership or interoperability. Cloudflare deployment and D1 changes require their own controlled release and post-deployment verification.

## Media and redistribution

Remote ActivityPub attachment URLs are treated as untrusted. Only public, non-deleted, non-blocked and non-moderated content can be considered for import. The importing member must explicitly confirm redistribution rights. Video import must use a supported native Blogger upload flow; the temporary VPS is not a permanent media store and must not relay or re-host video bytes. Until a supported destination is verified, retain the remote reference and clearly label it as origin-hosted rather than copying it into Blogger or Cloudflare storage.
