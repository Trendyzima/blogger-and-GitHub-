# Testagram ActivityPub runtime

## Production ownership

The only Testagram production runtime is this repository's Cloudflare Worker and D1 database. The `federation` repository is a pinned protocol library and conformance suite. `actions-rank` remains GitHub-Actions-only orchestration and contract validation.

No VPS, independent federation service, second member database, or Cloudflare R2 media bucket is introduced.

## Stable identity and discovery

A member must explicitly enable federation. New accounts default to disabled. Private Testagram profiles cannot enable public federation.

- WebFinger: `https://testagram.site/.well-known/webfinger?resource=acct:username@testagram.site`
- WebFinger alias: `https://www.testagram.site/.well-known/webfinger?resource=acct:username@testagram.site`
- Actor: `https://api.flixnet.testagram.site/ap/actors/{immutable-user-id}`
- Inbox: `{actor}/inbox`
- Outbox: `{actor}/outbox`
- Followers: `{actor}/followers`
- Following: `{actor}/following`
- Shared inbox: `https://api.flixnet.testagram.site/inbox`

Actor IDs are based on the immutable Testagram user ID, not the mutable username. WebFinger resolves the current username to that stable actor. Each enabled account has an RSA keypair; the private key is encrypted with the existing Worker encryption root and is never returned by the API.

## Implemented runtime routes

- `GET /.well-known/webfinger`: public discovery of enabled, public profiles.
- `GET /ap/actors/{id}`: ActivityPub actor document and public key.
- `GET /ap/actors/{id}/followers` and `following`: remote relationship collections.
- `GET /ap/actors/{id}/outbox`: local objects explicitly shared to the Fediverse.
- `POST /inbox` and actor inbox: authenticated inbound ActivityPub activities.
- `GET /api/federation/settings`, `POST /api/federation/settings`: member opt-in and follow-request preference.
- `POST /api/federation/follow`, `DELETE /api/federation/follow`: remote follow and undo. Follow discovery accepts ActivityPub actor URLs, Mastodon-style profile URLs, `@user@domain`, and `acct:user@domain` through WebFinger.
- `GET /api/federation/follow-requests`, `POST /api/federation/follow-requests/respond`: review inbound follow requests.
- `POST /api/federation/block`, `DELETE /api/federation/block`: per-member remote actor blocks.
- `POST /api/federation/publish`: explicitly share a member-owned, live Blogger post.
- `POST /api/federation/unpublish`: queue remote Delete activities for an explicitly shared post.
- `GET /api/federation/feed`: authenticated posts from remote actors the member follows.\n- The Settings screen exposes federation opt-in, follow-request preferences, remote follow, incoming request review, blocking, and a separate remote feed.

## Activity and delivery behavior

Inbound requests are bounded by payload size and rate limits. HTTP Signatures and body Digest are verified against a fetched actor key; the key must be owned by the signed actor. Activity IDs are deduplicated using the authenticated actor plus activity ID, preventing one remote server from pre-claiming another actor’s ID. If processing fails after the dedupe claim, the claim is released so a sender retry can be processed. Public Notes are accepted only from followed remote actors or when they reply to a local Blogger post. Remote HTML is sanitized and exposed as text to the initial feed API; it is not rendered as trusted markup. A reply to a local Blogger post generates a Testagram notification and is retained in the federation metadata store; it is not yet inserted into the existing Blogger comment thread.

Outbound activities are signed using RSA-SHA256. Durable D1 delivery jobs are claimed, retried with bounded exponential backoff and eventually marked dead. A remote server outage does not block local Blogger publishing.

A local post is eligible only when:
- the member has enabled federation;
- the member profile is public;
- the post is owned by that member in the existing Blogger post-owner ledger;
- Blogger confirms the connected blog is not private;
- Blogger confirms the post is LIVE and supplies its canonical HTTPS URL.

Publishing is explicit and idempotent. Existing member posts are not automatically exported.

When federation is disabled or a profile becomes private, the Worker stops new federation, queues Delete activities for previously shared objects, queues Undo activities for outbound follows, and allows only those revocation activities to drain.

## Media storage contract

Blogger remains the canonical media binary store. D1 stores metadata and references only.

- Local Testagram media must first be uploaded through Blogger's native media workflow.
- The existing `media_assets` registry stores owner, blog, Blogger URL, filename, MIME type, dimensions, duration and alt text.
- The current registration and proxy implementation supports Blogger-hosted image formats (JPEG, PNG, GIF, WebP and AVIF). Do not assume video/audio upload support until the Blogger-hosted URL and delivery path are verified for those types.
- Local federated Blogger posts include only image attachments whose URLs match Blogger media hosts.
- Remote ActivityPub attachments are retained as remote-reference metadata and are not embedded or presented as Blogger-hosted media. A future import must upload to Blogger and verify the resulting Blogger URL before it can become a local media asset.
- No media bytes are written to D1, GitHub, Cloudflare R2 or a VPS.

## Security and release gates

The current runtime rejects HTTP, credentials in URLs, private/reserved IP literals, nonstandard ports, unsafe hostnames, redirects and inbox hosts that differ from the remote actor host. This reduces SSRF exposure but does not yet provide DNS-resolution pinning against a malicious public hostname that changes its DNS answer. Production-wide federation should remain opt-in and limited until Cloudflare egress behavior and DNS-rebinding defenses have been independently tested.

Additional work before broad release:
- browser UI for federation opt-in, follow requests, remote profiles, feed and moderation;
- outbound local comments, likes and boosts, plus complete Undo/Delete propagation for every supported interaction;\n- render remote replies inside the existing local conversation thread, with author controls and moderation actions;
- key rotation and account recovery;
- DNS-rebinding/egress security review and interoperability testing against live Mastodon/Misskey instances;
- remote-media import to Blogger, including supported video/audio formats and verified Blogger delivery;
- integration tests using a real Cloudflare D1 preview and Worker staging deployment.

The GitHub PR build does not deploy the Worker or change production routes. Deployment occurs only through the authoritative repository's existing main-branch Worker deployment workflow after merge.
