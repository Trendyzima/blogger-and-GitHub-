# Testagram Fediverse integration

## Current state

The protocol foundation lives in `Trendyzima/federation`. It is a reusable ActivityPub library and conformance-test repository, not a deployed service. Its initial CI validates actor, Note, Create, Follow/Accept and inbound object-validation primitives.

**Fediverse is not yet enabled in Testagram production.** The existence of the protocol package does not mean remote actors can follow Testagram accounts or that Testagram posts are being delivered to Mastodon, Pleroma, Misskey or other ActivityPub servers.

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

Do not enable the feature or advertise the domain as federated until all runtime routes, database migrations, key lifecycle, delivery worker, moderation behavior, SSRF defenses, conformance tests and operational monitoring are implemented and verified in this repository.

The editorial scheduler remains a separate, human-approved Blogger workflow. It may only federate editorial posts after the same existing approval and dual-switch checks succeed and the content is explicitly public. It must not turn member posts into editorial posts or bypass post-level federation consent.
