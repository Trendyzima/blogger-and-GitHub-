# Testagram ActivityPub runtime

## Production ownership

The three-layer media architecture is Blogger (member-owned durable public media), Cloudflare Main Worker/D1 (authoritative product and federation control plane), and an optional Instabox VPS (metadata-only video-feed ingestion with a four-hour maximum scratch TTL). Federation is independent of the VPS and must continue when the VPS is offline. See [bounded VPS video-ingestion architecture](BLOGGER_CLOUDFLARE_VPS_VIDEO_INGESTION.md).


The only Testagram production runtime is this repository's Cloudflare Worker and D1 database. The `federation` repository is a pinned protocol library and conformance suite. `actions-rank` remains GitHub-Actions-only orchestration and contract validation.

The Instabox VPS is not part of federation. It may run only the separate bounded Blogger video-feed metadata ingestion lane defined in [BLOGGER_CLOUDFLARE_VPS_VIDEO_INGESTION.md](BLOGGER_CLOUDFLARE_VPS_VIDEO_INGESTION.md). It must never host WebFinger, actors, inbox/outbox, signing keys, delivery queues, remote fetches or federation state.

## Current deployment state

The release configuration targets the authoritative `flixnet-api` Worker on `api.blueski.top`; the manual production cutover must complete before this is considered live. Its production deployment passed D1 schema checks, Worker health, Google OAuth-start and public/protected API smoke tests ([run](https://github.com/Trendyzima/blogger-and-GitHub-/actions/runs/47655176401)). The read-only Cloudflare inventory confirms that the public `testagram.site/.well-known/webfinger*` route is still owned by `testagram-web`; it remains fail-closed until G3 acceptance and a separate reviewed handoff. The existing `api.testagram.site/*` and media routes were not changed.

## Live interoperability probe status

A read-only production probe confirms the API Worker health and capabilities endpoints return HTTP 200. API-host WebFinger returns the expected JRD 400 for a missing resource and JRD 404 for an unknown account. The public Mastodon WebFinger resource for `Gargron@mastodon.social` and Misskey WebFinger resource for `syuilo@misskey.io` both returned HTTP 200. Testagram's live `/api/federation/resolve` returned HTTP 404 for both known public handles with the generic "could not be resolved" response. This is an outbound-resolution acceptance failure, not evidence that either remote account is missing.

The API Worker NodeInfo 2.0 implementation is now in main source, but the production probe still returned 404 before that source change was deployed. A manually triggered, read-only GitHub Actions workflow now checks API health/capabilities, API-host WebFinger, NodeInfo 2.0, inbox media-type and signature rejection, and Mastodon/Misskey resolver parity. It performs no follows, publishing, D1 writes, DNS changes or route handoff.

The canonical `testagram.site` WebFinger route remains behind its separate legacy Worker ownership gate. A live fetch returned a GitHub Pages 404 page, but the current Cloudflare route owner was not re-inventoried in this session. Do not add, delete or overwrite the apex/www route from this Worker until the separate read-only Cloudflare route inventory confirms its owner and the G3 protocol acceptance gate is complete.

## Stable identity and discovery
The API-host WebFinger alias returns a JRD `subject` on the exact requested handle host (for example, `acct:alice@api.blueski.top` remains that subject). The public `acct:alice@testagram.site` alias is accepted by the API handler for the existing gated handoff, but the API Worker must not rewrite the requested host in the JRD subject. WebFinger fetches explicitly advertise `application/jrd+json`; actor, followers and outbox documents vary on `Accept`; actor inbox GETs return 405 with `Allow: POST`.

NodeInfo 2.0 reports `openRegistrations: true` because Google OAuth currently permits new users to create accounts; its public aggregate counts deliberately exclude private profiles and content.


### Public WebFinger route ownership gate

The Worker implements the WebFinger handler, but the public apex discovery route is still owned by the existing `testagram-web` Worker. That route is intentionally fail-closed until the separate federation protocol acceptance gate passes. Do not register the apex or www WebFinger route from this Worker while the legacy route exists: Cloudflare permits only one Worker owner for a route pattern.

The authoritative API Worker is deployed independently on the `api.blueski.top` custom domain. A fresh production probe confirms the deployed baseline exposes WebFinger and returns `application/jrd+json` with `Federated account not found` for a deliberately unknown API-host alias. The deployed parser returns `Unknown WebFinger resource` for the public `acct:username@testagram.site` domain. The merged source now accepts that public handle and returns the public handle while retaining the immutable API-host actor ID, but that source change is not yet deployed. This still does not replace the public `testagram.site` discovery endpoint. The public route handoff must be a separate, reviewed Cloudflare change after protocol acceptance; it must not delete or overwrite the existing route during an ordinary API deployment.


A member must explicitly enable federation. New accounts default to disabled. Private Testagram profiles cannot enable public federation.

- Public WebFinger target after the gated route handoff: `https://testagram.site/.well-known/webfinger?resource=acct:username@testagram.site`
- Public WebFinger alias after handoff: `https://www.testagram.site/.well-known/webfinger?resource=acct:username@testagram.site`
- Controlled API Worker WebFinger handler (deployed baseline alias): `https://api.blueski.top/.well-known/webfinger?resource=acct:username@api.blueski.top` (unknown account returns JRD 404 as expected)
- Controlled API Worker public-handle parser (merged source, pending deployment): `https://api.blueski.top/.well-known/webfinger?resource=acct:username@testagram.site`
- Controlled API Worker WebFinger handler (merged source, pending deployment): `https://api.blueski.top/.well-known/webfinger?resource=acct:username@testagram.site`
- Actor: `https://api.blueski.top/ap/actors/{immutable-user-id}`
- Inbox: `{actor}/inbox`
- Outbox: `{actor}/outbox`
- Followers: `{actor}/followers`
- Following: `{actor}/following`
- Shared inbox: `https://api.blueski.top/inbox`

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
- `GET /api/federation/feed`: authenticated posts and boosts from remote actors the member follows.
- `POST`/`DELETE /api/federation/interactions`: send or Undo a Like or Announce for an available post from an accepted followed account. Interaction state is per local member and remote object; delivery uses the durable outbox.

The Settings screen exposes federation opt-in, follow-request preferences, remote follow, incoming request review, blocking, and a separate remote feed.

## Activity and delivery behavior

Inbound requests are bounded by payload size and rate limits. HTTP Signatures and body Digest are verified against a fetched actor key; the key must be owned by the signed actor. Actor-document fetches are also signed with the local recipient's key when needed, supporting Mastodon Authorized Fetch instances that reject unsigned actor GET requests. Legacy draft-cavage signatures are attempted first; RFC9421 HTTP Message Signatures are used as a fallback for Mastodon 4.7+ servers that reject the legacy form. RFC9421 Authorized Fetch GET requests are signed without a synthetic `Content-Digest`; RFC9421 POST deliveries must include and sign a verified `Content-Digest`. The protocol library verifies both RSA and Ed25519 RFC 9421 signatures; the Worker continues to generate and use its existing RSA account keys for outbound signing, so this change does not rotate member keys or change the production key lifecycle. Activity IDs are deduplicated using the authenticated actor plus activity ID, preventing one remote server from pre-claiming another actor’s ID. If processing fails after the dedupe claim, the claim is released so a sender retry can be processed. Public Notes are accepted only from followed remote actors or when they reply to a local Blogger post. Remote HTML is sanitized to a safe plain-text representation for feed and conversation APIs; it is never rendered as trusted markup. Remote image, video and audio binaries are not embedded directly from arbitrary Fediverse servers. The feed card loads media only after the exact attachment has a verified Blogger-hosted copy; otherwise it renders an explicit user-clicked original link. Non-Blogger remote actor avatars fall back to initials. This avoids automatic third-party tracking and prevents the feed from making untrusted remote media requests. Eligible media can be imported only after explicit redistribution-rights confirmation. A reply to a local Blogger post generates a Testagram notification and is retained in the federation metadata store. The existing `/api/comments` read now merges visible local Blogger-thread comments with public, non-deleted ActivityPub replies keyed by the same canonical Blogger post URL. Remote comments retain their ActivityPub object ID and actor URL, are labelled as federated, and are filtered against the viewing member's remote-actor blocks and moderator hide decisions. Reports use the existing Testagram `/api/reports` and moderator review queue; resolving a report for a remote comment hides that object from Testagram conversations and the federated feed without pretending the remote server issued a Delete or erasing the object for other members. Local comments on an explicitly federated post are also published as ActivityPub Create/Note replies when the commenting member has federation enabled; delivery is queued to that member's accepted followers and remote participants discovered through a bounded recursive walk of the conversation thread (maximum depth 12 and 100 unique inboxes). Local comment creation remains successful if federation delivery cannot be queued.

Outbound activities are signed using RSA-SHA256. Durable D1 delivery jobs are claimed atomically, recover abandoned `sending` rows after five minutes, retry with capped exponential backoff plus jitter, and eventually move to dead-letter state. A shared D1 per-domain budget limits each remote host to five delivery attempts per rolling minute across concurrent Worker cron invocations. A remote server outage does not block local Blogger publishing. Local Like and Announce interactions are stored idempotently and their removal queues an Undo of the original activity. Deleting a local comment removes its local row and queues a federated Delete for its corresponding reply object and its bounded remote reply subtree. Inbound Delete marks the remote object deleted, clears its remote likes and boosts, and queues Undo for local likes/boosts against that object. Blocking or unfollowing a remote actor also queues Undo for the member's outstanding interactions and removes the actor's posts and boosts from the member's feed. Disabling federation queues Undo for outstanding remote interactions before the account is revoked. Inbound Announce activities are retained only when sent by a followed actor and reference an existing, public, non-deleted remote object; Undo removes the corresponding boost from the feed.

A local post is eligible only when:
- the member has enabled federation;
- the member profile is public;
- the post is owned by that member in the existing Blogger post-owner ledger;
- Blogger confirms the connected blog is not private;
- Blogger confirms the post is LIVE and supplies its canonical HTTPS URL.

Publishing is explicit and idempotent. Existing member posts are not automatically exported.

When federation is disabled or a profile becomes private, the Worker stops new federation, queues Delete activities for previously shared objects, queues Undo activities for outbound follows, and allows only those revocation activities to drain.

## Blogger-native comment reconciliation decision

Testagram's `social_comments` rows remain the canonical local conversation records. The Blogger API v3 Comments resource supports listing, reading, approving, deleting and removing content, but its documented method matrix does not expose comment insertion. The legacy Blogger Data API documents comment creation only for the authenticated blog owner and explicitly does not support a custom author. Therefore, mirroring arbitrary Testagram member replies into Blogger would misattribute authorship and is not an acceptable synchronization strategy.

The integration contract is:
- never copy a Testagram member comment into Blogger under the blog owner's identity;
- preserve the D1 comment ID and ActivityPub object ID as separate, stable identities;
- a future Blogger-to-Testagram import may be read-only, must retain Blogger's native comment ID, author, status and timestamps, and must use a unique `(blog_id, post_id, comment_id)` mapping to prevent duplicates;
- moderation or deletion in either system must not silently rewrite the other system's authorship or state.

References: https://developers.google.com/blogger/docs/3.0/reference/comments and https://developers.google.com/blogger/docs/2.0/developers_guide_protocol.

## Blogger-native comments: read-only import implemented

The comments endpoint now reconciles published Blogger-native comments for a post when its connected Blogger owner is signed in. It uses the Blogger API v3 comments.list endpoint with status=live, author-level view, and bounded pagination (at most three pages of 100 comments per refresh). Responses are capped at 1 MiB per page and parsed as strict UTF-8. Refreshes are rate-limited to six per owner per minute, and each fetched page is committed to D1 as a batch.

Imported comments live only in blogger_native_comments, keyed by a deterministic source ID and a unique (blog_id, blogger_post_id, blogger_comment_id) constraint. Repeated refreshes update the same row rather than duplicate it. A complete scan marks comments no longer returned by Blogger as unavailable; partial scans never infer deletion. Native author IDs, display names, profile URLs, timestamps and parent comment IDs are retained. HTML is reduced to plain text before it reaches the Testagram comment renderer.

The existing social_comments table remains the authoritative Testagram-authored ledger; ActivityPub replies remain their own source. Blogger comments are never copied into either table, cannot be edited or deleted from Testagram, and are displayed with a Blogger source label. A signed-in Blogger owner refreshes the source; other viewers see the last reconciled cache. If upstream refresh fails, cached comments remain available and the local/federated conversation still loads.

This is a read-only integration. Blogger's v3 API exposes comment list/get and moderation/deletion methods, but no insert method. Testagram therefore does not attempt to write member replies into Blogger.

## Actor signing-key rotation

The actor URL remains stable across key rotation. The rotate endpoint generates a fresh RSA-2048 key pair, encrypts the new private key with the existing account encryption service, moves the old public key into federation_actor_key_history, and switches outbound signing to the new key ID. Actor documents publish the current key plus up to nine unexpired retired public keys for a 30-day overlap so inbound signatures created before rotation can still be verified. Retired private keys are not retained. After switching keys, Testagram queues an ActivityPub Update containing the refreshed actor document to accepted followers so remote caches can refresh proactively. The endpoint requires an authenticated owner session and an enabled, public federation account, and is limited to two rotations per account/IP per hour. Google account recovery remains the authentication/recovery authority.

## Federated public discovery

A signed-in user loads public remote posts through `GET /api/federation/discovery?limit=100`. The endpoint requires authentication, is rate-limited per member, returns `Cache-Control: private, no-store`, and caps results at 100. It returns only public root posts from trusted actors; the remaining filters and two-hour feed behavior are described below. The Worker only admits root posts from actors followed by at least one Testagram member, within a 30-day window. It suppresses moderator-hidden and deleted objects, blocked actors for the current user, empty/oversized text, canonical-URL duplicates, and prolific actors beyond four candidate posts each and domains beyond twenty candidate posts each. Muted keywords are applied in the client before suggestions and result cards are shown. Hashtags are extracted from public text; the existing topic/phrase/place ranker analyzes that text alongside Blogger titles and labels. Posts from accounts the current user follows receive a modest 15% ranking-weight boost without inflating public counts. Unified search also returns matching federated public posts. The authenticated home/explore feed now interleaves Blogger posts with these attributed public Fediverse posts in a deterministic two-hour bucket. A 2:1 Blogger/Fediverse source pattern rotates each bucket, followed remote actors receive priority within the remote lane, and the client refreshes both sources at the bucket boundary. Remote items link to their originating server; Testagram does not copy or republish them.

## Blogger binary-upload verification

The live Blogger v3 discovery document was inspected at https://blogger.googleapis.com/$discovery/rest?version=v3. Its blogger.posts.insert method declares a Post JSON request and response, but does not declare supportsMediaUpload or a mediaUpload configuration. The generated Java client exposes generic inherited uploadType/uploadProtocol setters, but those generic methods are not proof that this specific Blogger method accepts binary media. The API Explorer and method reference document post insertion, not a standalone binary media upload. Therefore remote media import remains blocked pending a verified Blogger-supported binary upload endpoint or a real isolated test proving the upload produces a reusable Blogger-hosted URL. Do not send remote binaries to an assumed /upload endpoint or create hidden draft posts as a workaround.

## Media storage contract

Blogger remains the canonical media binary store. D1 stores metadata and references only.

- Local Testagram media must first be uploaded through Blogger's native media workflow.
- The existing `media_assets` registry stores owner, blog, Blogger URL, filename, MIME type, optional byte count, dimensions, duration and alt text; re-registering the same owner/blog/URL updates metadata while preserving the asset ID.
- Image metadata registration and proxy delivery support JPEG, PNG, GIF, WebP and AVIF. Images remain on Blogger; Cloudflare may temporarily cache image previews at the edge.
- Video metadata registration supports Blogger-hosted direct video URLs. The Testagram media route redirects video playback to the original Blogger URL so browser streaming/range requests go to Blogger; the video binary is not proxied into a Cloudflare object store.
- New Testagram video posts accept Blogger-hosted URLs only. Existing YouTube/Vimeo embeds may still render for compatibility, but are not treated as Blogger-stored media.
- Audio and arbitrary document uploads remain unsupported until a verified Blogger-native storage path exists. The public Blogger API does not declare a supported binary media-upload method.
- Local federated Blogger posts include only image attachments whose URLs match Blogger media hosts.
- Remote ActivityPub attachments are retained as remote-reference metadata. Validated HTTPS images can be previewed from the origin server; Testagram does not claim those bytes are locally hosted. A future permanent import must upload to Blogger through a supported binary-upload path and verify the resulting Blogger URL before it can become a local media asset.
- No media bytes are written to D1, GitHub, Cloudflare R2 or a VPS.

## Security and release gates

The current runtime rejects HTTP, URL credentials, private/reserved IP literals, nonstandard ports, unsafe hostnames, redirects and inbox hosts that differ from the remote actor host. Remote JSON responses and inbound ActivityPub request bodies are byte-limited while streaming; oversized streams are cancelled before full buffering, invalid or mismatched Content-Length values are rejected, and JSON uses fatal UTF-8 decoding. Inbox rate limiting runs before body consumption. This reduces memory-exhaustion and SSRF exposure but does not provide DNS-resolution pinning against a malicious public hostname that changes its DNS answer. Production-wide federation should remain opt-in and limited until Cloudflare egress behavior and DNS-rebinding defenses have been independently tested.

Remaining work before broad release:
- deploy the WebFinger profile lookup fix, complete the reviewed public apex/`www` WebFinger route handoff, and finish G3 live interoperability acceptance against real Mastodon/Misskey-compatible servers, including Create/Update, replies, Like/Announce/Undo/Delete and stable actor identity after username changes;
- complete DNS-rebinding/egress security review and verify Cloudflare outbound DNS behavior;
- perform the separately reviewed public WebFinger route handoff only after protocol acceptance;
- verify remote-media import to Blogger, including supported video/audio formats and a real reusable Blogger-hosted URL;
- complete integration tests using a real Cloudflare D1 preview and Worker staging deployment;
- add moderator restore and richer per-reply author controls; remote reply reporting and resolved-report hiding already use the existing Testagram moderation queue.

The GitHub PR build does not deploy the Worker or change production routes. Deployment occurs only through the authoritative repository's existing main-branch Worker deployment workflow after merge.

## Mastodon import and export behavior

Inbound Mastodon-compatible `Create` Notes are imported only from actors followed by at least one Testagram member or when they reply to an explicitly federated local post. Signed `Update` activities may change only an existing Note owned by the signing actor. If a remote Note becomes followers-only, its public body and attachment references are cleared from Testagram's public federated feed. Signed actor-profile `Update` requests refresh the cached remote actor document through the verified actor key. Remote actor lookup signs the GET with the requesting Testagram member's actor key when the remote instance requires Authorized Fetch, and retries with RFC9421 if the server rejects the legacy signature.

Outbound sharing is explicit per member and per Blogger post. Re-running Share/Sync fetches the live Blogger post again; if its content changed, Testagram sends an ActivityPub `Update` against the original Note ID so Mastodon edits the existing status rather than creating a duplicate. Unchanged posts are not redelivered. Remote image previews remain origin-hosted; no unverified media copy is created.


### NodeInfo 2.0

The Worker now serves `/.well-known/nodeinfo` and `/nodeinfo/2.0` on the API host. Counts are deliberately restricted to enabled public federation accounts and their local public objects; no private-profile totals are exposed. The deployment smoke test validates discovery links, schema version, ActivityPub protocol, closed registration and aggregate usage. The source is not live until a controlled Worker release; the apex/`www` route still requires a separate reviewed handoff.


## Signed runtime lifecycle regression

Main CI now exercises the actual federation request handler and delivery dispatcher against an in-memory SQLite database initialized from the authoritative D1 schema. A simulated remote actor signs inbound activities with its own RSA key; Testagram signs authorized actor fetches and outbound inbox deliveries with the local actor key. The regression covers inbound Follow acceptance, duplicate activity suppression, outbound Accept delivery, outbound Follow, a 503 delivery retry, inbound Accept, remote Undo, and local unfollow/Undo delivery. It also verifies WebFinger host binding, NodeInfo 2.0, ActivityPub content negotiation, and that invalid/unsigned inbox traffic is rejected before persistence.

The test uses a mocked remote network and an in-memory database only. It does not connect to production, create real follows, write production D1, alter Cloudflare routes or deploy a Worker. The separately triggered live smoke remains read-only. A signed production follow handshake still requires an explicitly designated test actor and a separately authorized production test window.

## Existing Mastodon instance media lifecycle

Testagram can discover existing Mastodon accounts through WebFinger, follow them through signed ActivityPub Follow activities, ingest their public Create/Update/Delete activities, and deliver Testagram's explicitly public posts to accepted Mastodon followers. Inbound attachments are bounded, HTTPS-validated and MIME/type checked. Images can be imported automatically after member rights confirmation through the member's own Blogger destination. Video imports use a member-assisted Blogger-native editor handoff and are promoted only after the exact Blogger player URL is verified in that member's media library. Outbound Blogger media is source-attributed; Blogger-native video player URLs are exported as HTML links, never falsely represented as raw video binaries. Private and followers-only material is not copied to public storage or exported publicly.
