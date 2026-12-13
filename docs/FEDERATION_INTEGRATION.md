# Testagram Fediverse integration

## Current state

The protocol foundation lives in `Trendyzima/federation`. It is a reusable ActivityPub library and conformance-test repository, not a deployed service. It supplies ActivityPub serialization, actor/object validation, HTTP Signature signing and verification helpers, and protocol conformance tests.

**Public Fediverse interoperability is not yet generally enabled on `testagram.site`.** Live checks on 9 December 2026 found that `testagram.site/.well-known/webfinger` is served by GitHub Pages and returns HTTP 404; the apex and `www` DNS answers resolve to GitHub Pages addresses rather than a Cloudflare-proxied Worker route. The controlled API host `api.flixnet.testagram.site` was healthy during the recorded check, but its WebFinger lookup returned HTTP 500. The authoritative main branch now includes the optional `member_profile_branding` LEFT JOIN in both username-based and immutable-ID profile lookups, and `worker/schema.sql` defines that table. This source correction is being given an explicit regression guard in the current pull request. It is not proof that the live Worker has received the correction: production WebFinger must be rechecked after a verified Worker deployment. Therefore Mastodon cannot yet reliably discover Testagram accounts through the advertised `@username@testagram.site` handle. Do not claim public federation is live or change DNS/Worker routing without the separately reviewed hosting and route handoff.


## Current deployment status — 9 December 2026

- `flixnet-api` is deployed on the `api.flixnet.testagram.site` custom domain. The production deployment workflow passed D1 schema verification, Worker health, Google OAuth-start and public/protected API smoke tests: [deployment run](https://github.com/Trendyzima/blogger-and-GitHub-/actions/runs/47655176401).
- The Worker contains handlers for ActivityPub actors, inbox/outbox, follows, interactions, moderation, delivery and discovery. The main runtime contains inbound Note/actor `Update`, visibility-downgrade reconciliation, edited-post `Update` delivery, and verified Blogger-hosted media previews. Full interoperability remains gated; federation is disabled by default per member and private profiles are excluded.
- No apex/`www` Worker route or DNS/proxy changes were made during this integration work; the existing GitHub Pages hosting path is preserved while the separate handoff is reviewed.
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
