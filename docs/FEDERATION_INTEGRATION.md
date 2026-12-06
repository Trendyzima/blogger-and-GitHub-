# Testagram Fediverse integration

## Current state

The protocol foundation lives in `Trendyzima/federation`. It is a reusable ActivityPub library and conformance-test repository, not a deployed service. It supplies ActivityPub serialization, actor/object validation, HTTP Signature signing and verification helpers, and protocol conformance tests.

**Public Fediverse interoperability is not yet generally enabled on `testagram.site`.** The authoritative ActivityPub Worker has been deployed on `api.flixnet.testagram.site`, and its health, OAuth-start and API smoke checks have passed. However, the public apex WebFinger route is still owned by the existing `testagram-web` Worker and remains fail-closed until the protocol acceptance gate and a controlled route handoff are complete. The existence of a deployed API runtime does not mean Mastodon, Pleroma, Misskey or other ActivityPub servers can yet discover and follow Testagram accounts through the public domain.


## Current deployment status — 6 December 2026

- `flixnet-api` is deployed on the `api.flixnet.testagram.site` custom domain. The production deployment workflow passed D1 schema verification, Worker health, Google OAuth-start and public/protected API smoke tests: [deployment run](https://github.com/Trendyzima/blogger-and-GitHub-/actions/runs/47653150818).
- The Worker contains handlers for ActivityPub actors, inbox/outbox, follows, interactions, moderation, delivery and discovery. Full interoperability remains gated; federation is disabled by default per member and private profiles are excluded.
- Cloudflare's read-only route inventory confirmed that `testagram.site/.well-known/webfinger*` is still owned by `testagram-web`. That existing route remains fail-closed until G3 acceptance. No public WebFinger route takeover or federation-specific DNS change was made.
- The API custom domain independently accepts `acct:username@api.flixnet.testagram.site` for controlled WebFinger/actor tests; this does not transfer or activate the public `testagram.site` WebFinger route.
- The per-domain delivery limiter uses an atomic D1 timestamp ledger to enforce five attempts in any rolling 60-second interval across concurrent cron invocations.
- The authenticated `GET /api/federation/discovery?limit=100` API returns only public root posts from trusted actors, suppresses hidden/deleted/blocked content, and is now interleaved with Blogger posts in authenticated home/explore feeds. This display integration does not make public WebFinger discovery live.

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

1. Complete G3 live interoperability acceptance against real Mastodon/Misskey-compatible servers: Follow/Accept, remote discovery, Blogger post delivery, replies in both directions, Like/Announce/Undo/Delete reconciliation, and username changes preserving actor identity.
2. Complete a separately reviewed public WebFinger route handoff from `testagram-web` to the authoritative Worker. Do not delete or overwrite the existing route as part of an ordinary API deployment.
3. Independently review Cloudflare egress behavior and DNS-rebinding defenses; the current hostname checks do not pin DNS answers.
4. Verify remote-media import only through a supported Blogger binary-upload path. Until then, remote attachments remain references and are not copied into Blogger.
5. Complete staging tests against real Cloudflare D1/Worker behavior and operational monitoring for delivery dead letters, retries, revocations and moderation.

The editorial scheduler remains a separate, human-approved Blogger workflow. It may only federate editorial posts after the same existing approval and dual-switch checks succeed and the content is explicitly public. It must not turn member posts into editorial posts or bypass post-level federation consent.
