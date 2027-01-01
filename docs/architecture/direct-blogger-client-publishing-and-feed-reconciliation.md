# ADR: Active-active Blogger publishing and decentralized feed reconciliation

**Status:** Source implementation and contract tests are in progress across Main, API, VPS and Flutter pull requests. This document does not claim production activation.
**Date:** 2027-01-01

## Objective and route topology

Blueski/Testagram operates two concurrently usable publishing routes for each member's own Blogger blog:

1. **Route 1 — hybrid:** Flutter/web client → Cloudflare Main Worker → signed private Instabox relay → member-owned Blogger blog.
2. **Route 2 — direct:** Flutter client → Google identity verification and Blogger authorization → member-owned Blogger API. The actual Blogger post preflight and insert bypass Main, Cloudflare and Instabox. Main still authorizes the operation and remains the canonical identity, ownership, D1 ledger, reconciliation and feed authority.

Different post operations may use either route concurrently. The routes are not competing identity systems and are not two independent publication ledgers. They share one operation key and one canonical Main state machine.

The VPS remains a narrowly scoped Route 1 relay and bounded video-feed metadata worker. It must not authenticate members, decide blog ownership, write D1, persist Blogger access tokens or post bodies, or become a general backend. Blogger remains the permanent post/media owner.

## Canonical identity and operation state

- Blueski authentication establishes the canonical member ID. Google authorization is a separate provider identity linked to that member; an email string alone is not an identity binding.
- The client obtains the selected writable blog from Main's authenticated account response. Main rechecks ownership and ADMIN/AUTHOR permission at each operation transition.
- One stable `Idempotency-Key` identifies the operation across both routes. The direct route writes the same value into Blogger `customMetaData.blueskiPublishKey`; hybrid publishing preserves the corresponding operation marker.
- Main's D1 `publish_requests` row is the canonical operation ledger. Direct admission and the one-time provider claim are compare-and-swap transitions, preventing a hybrid retry and a direct insert from both claiming the same operation.
- Blogger does not enforce uniqueness of the metadata key. A complete paginated preflight, stable marker, Main's one-time claim and later reconciliation reduce duplicates, but do not justify claiming mathematical exactly-once delivery against every external writer or distributed failure.

## Route 1 — hybrid

1. The client submits the post and stable operation key to Main.
2. Main authenticates the member, validates the content and media references, verifies the connected writable Blogger blog, and reserves the canonical D1 operation.
3. Main sends a bounded signed request to the VPS using a dedicated Cloudflare Access service-token pair and a separate Blogger-publish HMAC key.
4. The VPS completes a paginated Blogger preflight for the operation marker. One match is reconciled; multiple matches or an incomplete scan fail closed. If no match exists, the relay makes one insert and never blindly retries an ambiguous provider result.
5. The VPS holds the short-lived Blogger access token and post payload only in memory for the signed request. It does not persist them or add them to the video metadata spool.

A relay-capacity failure is a pre-provider failure and may permit Route 2 to take over. A Blogger-provider rejection is not a relay failure.

## Route 2 — direct mobile publishing

1. Flutter obtains the linked Google subject, verified email and writable blog from Main. It obtains a fresh Google ID token through Google Sign-In and verifies its subject, email, audience and expiry against the linked Main identity.
2. Flutter requests the Blogger scope. The resulting short-lived Blogger access token stays in memory and is sent only to Google's Blogger API.
3. Before any direct Blogger insert, Flutter calls Main's `/api/posts/direct-admit`, then performs a complete paginated Blogger duplicate preflight using the same operation marker.
4. If no matching post exists, Flutter calls Main's `/api/posts/direct-provider-claim`. Only a successful one-time claim permits the single Blogger insert.
5. A definitive provider 4xx rejection other than 408 is reported through `/api/posts/direct-provider-failure`. A timeout, connection loss, malformed receipt or other ambiguous outcome remains unknown; it must not be converted into a retryable failure.
6. After Blogger confirms a post, Flutter sends only `blogId`, `postId` and the operation key to `/api/posts/direct-reconcile`. It never sends the Blogger access token or post body to Main.
7. Main re-fetches the exact Blogger post using its own linked server-held grant, verifies member/blog ownership, provider post identity, published state and `customMetaData.blueskiPublishKey`, compares the canonical payload digest, and atomically records the D1 receipt, owner mapping, public feed index and feed revision.

If the receipt call is interrupted, the post remains a successful Blogger publication with canonical reconciliation pending. The same key is retained for recovery; no new insert is started while the provider outcome is unknown.

## Failover and shared provider quota

Automatic hybrid-to-direct handoff is allowed only when Main proves a definitive failure before Blogger contact:

- HTTP 429 with `failureStage=hybrid_admission`; or
- HTTP 503 with `failureStage=relay_unavailable`.

An unstructured Cloudflare response, timeout, unknown provider outcome, or Blogger-originated 429 never authorizes a second route insert. Blogger's provider quota is shared by both routes; switching transport cannot bypass it. A recorded direct-provider 429 may be retried through the direct route with the same key only after the shared provider quota or permission issue is resolved. It must not trigger a hybrid retry.

Route 2 currently handles supported text posts without `sourceMediaAssetId`. Media-draft finalization and posts requiring verified registered media assets remain on Route 1 until an equivalent direct flow is implemented. Media must never be silently dropped to force failover.

## Unified feeds and ownership

Main remains the canonical feed and privacy authority. Direct publication receipts are indexed through the same Blogger post identity and owner mapping as hybrid publications. WebSub and scheduled reconciliation remain recovery mechanisms, not competing publication ledgers. Every ingestion path must converge on the same canonical `(blog_id, blogger_post_id)` identity and must not create duplicate feed rows.

Feed visibility, following, blocks, moderation, ranking and creator ownership remain Main-governed. The client must not treat a direct Blogger API response as permission to bypass these policies or independently write a canonical feed record.

## Security and resilience

- Never collect or store a Google password.
- Never persist the direct Blogger access token or refresh token in Flutter preferences, local files, logs, analytics, URLs or feed records.
- Never send the direct post body or Google access token to Main or the VPS.
- Never expose VPS relay credentials, HMAC keys or private hostnames to the client.
- Keep the Blogger-publish Access/HMAC credentials distinct from video-ingest, D1 journal and federation credentials.
- Treat Blogger HTML as untrusted and preserve existing content, media, privacy and moderation validation.
- Preserve existing member accounts, connected blogs, OAuth grants and Blogger posts. No account migration or destructive schema rewrite is part of this route.

## Acceptance and production boundary

The implementation is accepted only when API contract checks, Main Worker/D1 integration tests, deterministic concurrency and failure tests, backend relay security/build checks, and Flutter analysis/tests pass against the same coordinated operation contract. Tests must cover relay saturation versus provider quota, ambiguous provider acceptance, concurrent direct receipts, hybrid/direct handoff, restart/duplicate discovery and recovery when Blogger confirms publication but Main's D1 commit fails.

Passing source and CI checks does not itself authorize production activation. Production relay enablement, OAuth client configuration, secrets, deployment and cutover remain separate controlled operations and must be verified independently.
