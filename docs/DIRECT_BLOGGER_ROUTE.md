# Active-active Blogger publishing and synchronization routes

## Purpose

Blueski/Testagram operates two live publishing routes at the same time:

- Route 1 (hybrid): Blueski client -> Cloudflare Main Worker -> signed private Instabox relay -> the member's Blogger blog.
- Route 2 (direct): Blueski client -> Google Identity Services -> the member's Blogger API.

Route 1 is the normal hybrid path for supported posts. Route 2 is an independently usable direct path and can take over when Main reports a definitive hybrid admission/routing failure before Blogger has been contacted. After a direct Blogger 429, the user may retry the same operation through Route 2 only after the shared Blogger quota window has recovered; this is not an immediate fallback and cannot bypass provider quota. Route 2 is not a dormant manual fallback. Different post operations can use both routes concurrently.

The direct route's actual Blogger write/read requests in src/blogger-direct.ts do not pass through the Blueski Worker, Cloudflare or Instabox. The two routes share a stable Blogger customMetaData operation key and canonical (blogId, postId) identity.

## Shared operation identity and route coordination

- Both routes carry the same Idempotency-Key into Blogger customMetaData as blueskiPublishKey.
- Route 1 reserves the canonical D1 publish_requests operation, verifies the member-owned blog and sends a signed one-shot request to the VPS. The VPS performs a complete paginated Blogger preflight before a single insert.
- Route 2 performs its own complete paginated preflight before inserting. It is invoked after a definitive pre-provider hybrid admission/routing failure, or on a later user retry after Main has recorded a definitive direct Blogger 429. The latter remains subject to the same provider quota and is never retried immediately as a quota workaround.
- Never start a direct insert after a hybrid timeout or unknown provider result. Reconcile the same key first. A Blogger provider quota/429 applies to both routes because both ultimately use the same Blogger API quota.
- Blogger does not enforce unique idempotency keys. The shared metadata key and preflight reduce duplicates, but do not claim exactly-once behavior against every distributed race or unrelated publisher.
- Main's D1 ledger remains the durable canonical publication receipt and community-feed authority. After a direct Blogger insert, the client submits only the blog ID, post ID and operation key to `/api/posts/direct-reconcile`. Main re-fetches the exact post with the member's server-held Blogger grant, verifies the connected writable blog, provider post identity and `customMetaData.blueskiPublishKey`, revalidates content policy and compares a server-generated digest of the original blog/title/content/labels/draft payload, then atomically records the receipt, owner mapping, public post index and feed revision. WebSub/scheduled reconciliation remains the recovery path if the receipt call is interrupted; client-side owner sync never bypasses privacy, moderation, follow, block or ranking policy.

## Identity and authentication

Blueski email/password authentication remains the canonical Blueski member login. It does not grant Google Blogger access and Blueski must never collect a Google password. The member separately grants the Blogger OAuth scope to Google. Before using the access token, the client verifies the returned Google `sub`, verified email, and email address against the Blogger identity already linked to that Blueski member by the canonical account authority. A mismatch aborts before any Blogger write.

The Google access token is held in memory only. It must not be written to localStorage, sessionStorage, IndexedDB, URLs, logs, analytics, or error reports. A short-lived token must be reacquired after reload or expiry.

The public OAuth client ID is configuration, not a client secret. Production must use the registered web OAuth client, exact Blueski origins, and the Blogger API enabled in its Google Cloud project.

## Publishing and duplicate prevention

Blogger's posts.insert endpoint does not accept a server-enforced idempotency key. This route writes a stable operation key into the Blogger Post `customMetaData` field. Before every insert or retry it scans the complete paginated post list for that key. If the scan cannot complete, or if more than one post carries the same key, it fails closed rather than issuing another insert or choosing an arbitrary match. The returned Blogger `blog.id` and `post.id` are the canonical source identity.

This protects retries within this direct route, including an ambiguous network timeout after Blogger accepted the insert. It cannot provide a distributed exactly-once guarantee against another independent publisher that does not preserve the same Blueski operation key. For that reason, the composer integration must route one user action through exactly one publishing adapter and retain its operation key until the result is reconciled.

## Unified feed synchronization

Direct reads use Blogger posts.list with the same member-owned blog IDs and Google-authorized identity. Merge rows by immutable `blogId:postId`; use normalized canonical post URL only as a fallback for legacy rows lacking source IDs. Keep existing privacy, follow, block, mute, ranking, moderation, and creator-ownership policy in the canonical feed layer. Do not turn a direct client fetch into a public bypass around those rules.

## Application integration in this branch

The authenticated `/api/me` response now exposes `bloggerOnboarding.googleSubject` only when the linked Google identity has a verification timestamp. The frontend carries that subject and the verified email into the direct route; the browser verifies the newly granted OAuth account against both values before a Blogger operation.

When the linked Google identity and registered public OAuth client are available, the composer first attempts the hybrid route. It invokes the direct route only for an explicit `hybrid_admission` or `relay_unavailable` response proving Blogger was not contacted. It never treats an unclassified 429/503, provider 429, timeout or unknown outcome as permission to race a direct insert. After direct success, Main verifies and commits the direct receipt before the composer clears the local operation key. If receipt reconciliation is interrupted, the same key remains available for a safe retry. The direct publishing route currently supports published text/link posts only; drafts, media attachments, media-draft finalization, polls and quoted posts remain on their existing supported paths in this revision.

The account panel includes an explicit user-triggered direct synchronization action for the signed-in member's own connected blogs. The returned posts are merged with the existing feed state using Blogger identity and canonical URL de-duplication. This direct read is an owner-side supplemental feed sync; the server-indexed unified feed remains responsible for community-wide posts and existing privacy, follow, block, moderation, and ranking rules.

## Remaining production boundaries

- The authenticated `/api/me` response supplies the existing public Blogger OAuth client ID from the canonical Worker configuration, so no new frontend secret or duplicate client-ID configuration is required. An optional `VITE_GOOGLE_CLIENT_ID` fallback exists for development only. Confirm that the existing Google OAuth client has the exact Blueski web origins authorized; no OAuth client secret belongs in frontend configuration.
- The direct route bypasses Cloudflare and Instabox for its Blogger write/read requests. Media upload/registration, drafts, and media-draft finalization still use their existing supported paths; the entire media pipeline is not yet independent.
- Blogger does not provide a server-enforced idempotency key. Metadata preflight plus same-browser Web Locks reduce duplicate risk, but cannot guarantee distributed exactly-once insertion across separate devices or unrelated publishers.
- The direct route has mocked API regression coverage, including duplicate-key collisions, explicit failover classification, direct receipt verification and canonical D1 reconciliation. A controlled real-account Blogger test and latest-head CI results are still required before production enablement.
- No existing account records or Blogger ownership records are migrated or modified by this branch.
