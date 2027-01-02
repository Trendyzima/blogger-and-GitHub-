# ADR: Dual-route member-owned Blogger publishing and feed reconciliation

**Status:** Both route implementations exist in Main and Flutter source. Route 1 relay activation and real member-owned Blogger acceptance remain gated; this document does not claim production publishing is live.
**Date:** 2027-01-02

## Objective

Provide two coordinated publishing routes to the same member-owned Blogger blog. Route 1 is the signed Main-to-VPS hybrid path. Route 2 is the direct client-to-Blogger path. Both use one canonical operation key, one Main-owned publication ledger, one owner/blog/post identity, and one canonical feed receipt.

The VPS is required for Route 1, but it is not a general API origin, identity authority, authorization service, D1 mirror, or permanent media origin. Route 2 does not require the VPS. Neither route may create a second Blogger post because a request timed out or a response was lost.

## Route 1 — hybrid Main → VPS → Blogger → Main

1. The web or Flutter client submits a supported post operation to Main with a stable idempotency key.
2. Main authenticates the Blueski member, verifies the exact connected Blogger blog and writable role, validates the post, and reserves the operation in its D1 publication ledger.
3. Main sends one bounded request to the existing private ingest.blueski.top/v1/publish origin. The request carries the exact member-owned blog ID, short-lived Blogger access token, operation key and post payload. It is authenticated with a dedicated Cloudflare Access service-token pair and a separate HMAC-SHA256 key, timestamp and one-use nonce.
4. The VPS performs a complete paginated duplicate preflight against Blogger using the same operation key. One match is reconciled; multiple matches or incomplete pagination fail closed. If no match exists, it makes one provider insert. An exact Main-verified source draft may be updated and published in place.
5. The VPS stores only bounded operation hashes and the minimum terminal Blogger receipt needed for restart-safe deduplication. Access tokens, cookies, post bodies and media bytes are memory-only and never enter persistent state or logs.
6. Main verifies the provider receipt against the canonical operation, member ownership and exact Blogger post, then commits the D1 receipt and feed-index state. Main remains authoritative for identity, authorization, privacy, moderation and feed visibility.

The VPS relay is disabled by default until its dedicated secrets, private Access policy, existing tunnel route, persistent state directory and real acceptance checks are verified. Do not add a second public listener or replace the existing tunnel origin.

## Route 2 — direct client → Google identity/Blogger OAuth → Blogger → Main

1. Main first admits the same canonical operation through an owner-scoped D1 compare-and-swap. Admission contains the blog ID and operation key, not the post body or Blogger token.
2. The client verifies the Google identity against the member's linked Google subject/email and requests the Blogger OAuth scope https://www.googleapis.com/auth/blogger through the approved public OAuth client. Google sign-in alone is not a Blogger publishing grant.
3. The client holds the short-lived Blogger access token in memory and sends the post directly to the Blogger API for the exact member-owned blog. The post carries the same operation key in customMetaData.blueskiPublishKey and the Main-issued publication marker.
4. Immediately before a new provider insert, the client obtains Main's one-time provider claim. Main returns a unique providerAttemptId. The client retains that exact attempt ID for the lifetime of the provider attempt.
5. After Blogger confirms the post, the client sends Main only the blog ID, post ID and operation key. Main uses its linked grant to verify the exact post, owner and published state, then commits the canonical D1 receipt and unified-feed index.
6. If Blogger returns a definitive 4xx rejection other than 408, the client sends a provider-failure receipt containing the exact Main-issued providerAttemptId. Main may reopen the same operation for a same-key retry only when the recorded direct-provider failure is a definitive 429. If Main cannot acknowledge the failure receipt, the operation remains unresolved and the client must resume with the same key and attempt identity.

Route 2 bypasses the VPS and sends the post body directly to Blogger. It does not bypass Main identity/ownership admission, the D1 publication ledger, or canonical receipt reconciliation. It therefore does not provide a publishing path when Main/D1 is unavailable or unable to admit/reconcile the operation.

The current direct client eligibility is intentionally bounded to supported public text/link posts without media, polls, quotes or drafts. Unsupported post types remain on the appropriate Main-mediated publishing/editor path; do not silently strip features to force Route 2.

## Handoff and failure policy

| Observed result | Safe action |
|---|---|
| Route 1 fails definitively before Blogger provider contact (failureStage=relay / relay_unavailable) | Route 2 may be admitted with the same operation key and Main's D1 ownership checks. |
| Main hybrid admission is rejected before relay/provider contact | Route 2 may be admitted only if Main can still durably admit and reconcile the operation. |
| Blogger provider returns 429 on Route 1 | Do not switch to Route 2. Blogger quota is shared. Defer the operation. |
| Blogger provider returns 429 on Route 2 | Record the exact provider failure receipt, then retry Route 2 with the same operation key after the provider permits it. Do not switch to Route 1. |
| Provider timeout, 408, 5xx, lost response, or uncertain write outcome | Mark unknown and reconcile the same operation. Never race a second insert or change routes. |
| Main/D1 admission or reconciliation unavailable | Neither route may claim canonical success. Preserve the operation for safe same-key recovery; do not bypass Main's ownership ledger. |
| Multiple Blogger matches or incomplete duplicate scan | Fail closed and require reconciliation. |

The operation key is shared across both routes and stored in Blogger customMetaData.blueskiPublishKey. The provider-attempt ID fences one provider attempt; it is not a replacement operation key. Stale receipts must never release or overwrite a newer attempt.

## Identity, privacy and data ownership

- Blueski authentication identifies the member. Google identity and Blogger OAuth are separate and must be explicitly linked to that member.
- Never collect a Google password or persist a Blogger access token/refresh token in browser storage, Flutter preferences, URLs, logs, analytics or feed records.
- Main alone verifies blog ownership and writable role. A client-supplied blog ID is never sufficient evidence.
- Every member publishes through their own connected Blogger blog. There is no central Testagram Blogger publisher and no cross-member blog selection.
- Blogger remains the durable origin for Blogger posts and public media bytes. The VPS is not a media origin, binary cache, general SQL mirror or user database.
- Main owns canonical publication receipts, post-owner records, feed visibility, privacy, moderation and deletion state.
- Do not migrate, import, rewrite or modify existing member accounts, connected Blogger grants, Blogger posts or account records as part of this work.

## Idempotency and reconciliation

Blogger's create endpoint is not assumed to provide a native idempotency-key contract. Both routes therefore use the same marker and operation key:

- customMetaData.blueskiPublishKey is the durable provider-side operation marker.
- publish_requests is Main's canonical operation ledger, scoped to member, blog and idempotency key.
- providerAttemptId is created by Main immediately before a direct client provider write and is required for a definitive provider-failure receipt.
- Before a new insert or retry, the publishing route must complete a paginated provider duplicate scan. One match is reconciled; multiple matches or incomplete scans stop the operation.
- Canonical feed identity is (provider='blogger', blog_id, blogger_post_id). Title/content similarity is never identity.
- Concurrent Route 1/Route 2 admissions and stale receipts must be fenced by Main D1 compare-and-swap and deterministic race tests.

## Feed reconciliation

Both routes converge on the same Main feed pipeline. A verified Blogger post creates or updates one canonical owner/feed record; it does not append a second copy. The direct client may refresh the just-published member blog immediately, but Main remains responsible for the globally authorized unified feed, Explore/search indexing, visibility, following, moderation and deletion rules.

Public Blogger reads may be performed without a Google access token only where the blog and post are genuinely public. Private/restricted content must never be exposed through a public read or cache. A client-only refresh is not a substitute for Main's server-side source discovery and global feed reconciliation.

## Implementation and acceptance gates

1. Main, Flutter and API contracts agree on the two route flows, shared operation key, provider-attempt fencing, response status and receipt schema.
2. Route 1 tests cover Access/HMAC authentication, nonce replay, body tampering, bounded admission, restart recovery, duplicate preflight, provider-vs-relay error classification and no token/body persistence.
3. Route 2 tests cover Google identity binding, Blogger scope, exact blog ownership, provider claim, definitive 4xx failure receipt, 429 same-key resume, timeout/5xx ambiguity and duplicate preflight.
4. Cross-route tests cover simultaneous admission, route handoff only before provider contact, stale receipt rejection, restart and exactly-one Blogger post.
5. A dedicated test account and test-owned Blogger blog prove both routes and reconciliation. Do not use real member blogs for acceptance.
6. Production Route 1 activation requires dedicated VPS and Main secrets, the existing private Access/tunnel route and verified persistent state. Route 2 requires the correct OAuth client/origin/scope configuration.
7. Production acceptance separately verifies the deployed Worker/source SHA, D1 schema and live member-owned Blogger behavior. CI or a preview deployment alone is not production acceptance.

## Current source status

- Main contains the hybrid relay adapter, direct admission/claim/failure/reconciliation handlers and web direct client path.
- Flutter contains the direct Blogger publisher and Main-owned provider claim/failure receipt path.
- The VPS repository contains the signed bounded Route 1 relay and durable minimal operation state. The relay remains disabled by default until its private credentials and ingress are configured and verified.
- API contracts define Route 1 and Route 2, including the provider-attempt failure receipt.
- Production publishing through both routes has not yet been proven with a real member-owned test blog. Do not claim live activation from source code or green CI alone.
