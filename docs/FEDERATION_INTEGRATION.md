> **Superseded historical audit.** This document records an earlier December 2026 domain/runtime investigation. Its `testagram.site`, `api.flixnet.testagram.site` and manual-deployment statements are not current production configuration. The canonical web origin is now `https://blueski.top`, the API origin is `https://api.blueski.top`, and the current federation contract is documented in [FEDERATION_RUNTIME.md](./FEDERATION_RUNTIME.md). Do not use this historical snapshot to configure DNS, Worker routes or public handles.

# Testagram Fediverse integration

## Current state

The protocol foundation lives in `Trendyzima/federation`. It is a reusable ActivityPub library and conformance-test repository, not a deployed service. It supplies ActivityPub serialization, actor/object validation, HTTP Signature signing and verification helpers, and protocol conformance tests.

**Public Fediverse interoperability is not yet generally enabled on `testagram.site`.** Fresh production probes on 13 December 2026 established three distinct results:

- `https://api.flixnet.testagram.site/.well-known/webfinger?resource=acct:ci-probe-20261213@api.flixnet.testagram.site` returns HTTP 404, `application/jrd+json`, body `{"error":"Federated account not found"}`. This is the expected private-safe response for a deliberately nonexistent API-host alias and confirms the controlled Worker WebFinger handler is exposed.
- The same API route with `acct:ci-probe-20261213@testagram.site` returns HTTP 404, `application/jrd+json`, body `{"error":"Unknown WebFinger resource"}`. The currently deployed parser still rejects the intended public handle domain.
- Both `testagram.site/.well-known/webfinger` and `www.testagram.site/.well-known/webfinger` return the generic GitHub Pages HTML 404 page, not a JRD response. The public route handoff has not occurred.

The earlier 9 December HTTP 500 on the controlled API endpoint was not reproduced in this latest probe. The remaining API-side issue is now specifically the public handle-domain parser, not a missing API route.

The source now accepts the intended public `acct:username@testagram.site` handle on the API Worker while keeping the immutable actor ID on `api.flixnet.testagram.site/ap/actors/{user-id}` (Blogger/Testagram PR #389). This source change is merged but has not yet been deployed to the production Worker. The current deployed Worker therefore still needs a separate controlled verification after its next justified manual release. The public apex and `www` WebFinger route remains owned by the existing `testagram-web` Worker; no route or DNS handoff has occurred. Do not claim public federation is live until the source change is deployed, the public route is handed off safely, and real-server interoperability is verified.

## Deployment and release gates — 13 December 2026

- The healthy deployed API Worker baseline is version `171a1b81-3dd2-4b19-902f-f0bec4d8373f` on the `api.flixnet.testagram.site` custom domain. The release workflow is manual; ordinary source merges do not deploy the Worker or mutate D1.
- The controlled API WebFinger handler is exposed and returns JRD correctly for the API-host alias; an unknown probe returns the expected private-safe 404. The deployed parser still rejects `acct:username@testagram.site` with `Unknown WebFinger resource`. The public apex and `www` endpoints still return GitHub Pages HTML 404 responses.
- The merged source now supports the public handle domain while preserving immutable API-host actor IDs, but that specific parser change is not yet deployed. The apex and `www` WebFinger route remains owned by the existing `testagram-web` Worker; no DNS, route or hosting change has been made.
- The Worker contains actor, inbox/outbox, follows, interactions, moderation, delivery and discovery handlers. Federation remains member-opt-in; private profiles and non-public content remain excluded.
- The per-domain delivery limiter uses an atomic D1 timestamp ledger to enforce five attempts in any rolling 60-second interval across concurrent cron invocations.
- The authenticated `GET /api/federation/discovery?limit=100` API returns only public root posts from trusted actors, suppresses hidden/deleted/blocked content, and is interleaved with Blogger posts in authenticated home/explore feeds. This does not make public WebFinger discovery live.
- Independent DNS-rebinding validation and live Mastodon/Misskey interoperability remain release gates. URL hostname checks and passing unit tests do not prove connection-time DNS/IP safety.
## Runtime ownership

This repository remains the only production runtime for Testagram. The existing Cloudflare Worker owns:
- Member identity and canonical profile mapping
- Per-account federation opt-in and post visibility decisions
- Actor, WebFinger, inbox, outbox, followers and following HTTP endpoints
- D1 persistence, activity deduplication, remote actor cache and follow relationships
- HTTP Signature verification and outbound activity signing
- Safe outbound delivery, retries, moderation, blocks, deletion and audit logs

The `federation` repository owns protocol serialization, parsing, validation and reusable conformance tests. It must not deploy an independent API or keep its own member database.

`actions-rank` remains GitHub-Actions-only orchestration and cross-repository CI. It does not publish federated activities or access private member data.

## Required production behavior

1. **Account opt-in:** federation is disabled until a member explicitly enables it. Existing profiles are not silently federated.
2. **Post visibility:** only public posts can be sent to public recipients. Private, followers-only, deleted, blocked and moderated content is excluded.
3. **Canonical identity:** WebFinger resolves `acct:username@testagram.site` to a stable ActivityPub actor document. Username changes must not orphan actor IDs.
4. **Inbound trust:** verify HTTP Signatures and Digest against a verified HTTPS actor key; enforce timestamp freshness, payload limits, actor/object attribution, replay protection and idempotency.
5. **Outbound trust:** HTTPS only, no redirects, private/reserved IP protection, bounded timeouts, per-domain limits, deduplicated inboxes and bounded exponential retry.
6. **Moderation:** local blocks, account suspension, reports, content deletion and privacy changes take precedence over remote activity.
7. **Remote content:** sanitize HTML to a strict allowlist, never execute remote markup, and proxy media only after content-type and size validation.
8. **Reliability:** inbox writes are idempotent; delivery jobs are durable and do not block local publishing. Failed remote servers cannot prevent local posts.
9. **No artificial activity:** no generated likes, follows, boosts, replies or fabricated popularity.

## Production activation gates

The API runtime and D1 schema are deployed, but public federation must remain opt-in and must not be advertised as generally available until the remaining release gates are closed:

1. Deploy and verify the WebFinger profile lookup fix on `api.flixnet.testagram.site`; then complete the separately reviewed apex/`www` WebFinger route handoff so `acct:username@testagram.site` resolves publicly.
2. Complete G3 live interoperability acceptance against real Mastodon/Misskey-compatible servers: Follow/Accept, remote discovery, Blogger post delivery and edits, replies in both directions, Like/Announce/Undo/Delete/Update reconciliation, and username changes preserving actor identity.
3. Independently review Cloudflare egress behavior and DNS-rebinding defenses; the current hostname checks do not pin DNS answers.
4. Verify remote-media import only through a supported Blogger binary-upload path. Until then, remote attachments remain external references/previews and are not copied into Blogger.
5. Complete staging tests against real Cloudflare D1/Worker behavior and operational monitoring for delivery dead letters, retries, revocations and moderation.

The editorial scheduler remains a separate, human-approved Blogger workflow. It may only federate editorial posts after the same existing approval and dual-switch checks succeed and the content is explicitly public. It must not turn member posts into editorial posts or bypass post-level federation consent.


## Federated media attachments

When Testagram exports a Blogger-owned post, it extracts only HTTPS image/video URLs from Blogger media hosts. Image attachments are emitted as ActivityStreams `Image`; registered video assets are emitted as `Document` with their verified MIME type (`video/mp4`, `video/webm` or `video/ogg`). Video sources are resolved against the owner's registered Blogger media metadata so extensionless Blogger URLs can still carry a correct video MIME type. Unregistered or unsupported video formats are not guessed into a potentially invalid attachment. Attachment count is bounded and duplicate URLs are removed.

When Testagram imports a remote ActivityPub post, it stores only the remote attachment references in federation metadata. The Home discovery API returns those validated HTTPS references and the Testagram feed card renders remote images, video and audio from their originating hosts. Remote binaries are not copied into Blogger, D1, R2 or Worker storage. The UI labels this clearly as origin-hosted remote media.

Regression coverage: `npm run test:federation-media`. This verifies outbound Blogger image/video attachment extraction, host and protocol rejection, duplicate/count limits, and remote Home-feed media rendering. Protocol delivery still requires a live Mastodon/ActivityPub server test; unit tests do not claim live delivery.


## NodeInfo discovery

The API Worker source now exposes `/.well-known/nodeinfo` and `/nodeinfo/2.0`. The discovery document advertises the NodeInfo 2.0 schema on the API host. The schema reports ActivityPub support, closed registrations, and aggregate counts limited to federation-enabled public profiles and their public local objects; private profiles are excluded. Handler-level regression tests and post-deployment smoke checks are in place. This source change is merged only after CI; until the next justified Worker deployment, production still returns 404 for NodeInfo on the API host. The public apex and `www` well-known route handoff remains separate and unmodified.
