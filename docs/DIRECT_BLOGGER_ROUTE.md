# Direct Blogger publishing and synchronization route

## Purpose

Provide a second publishing/read path that runs from the member's browser directly to Google's Blogger API. The request path is:

`Blueski client -> Google Identity Services -> Blogger API`

The publish and read requests in `src/blogger-direct.ts` do not call the Blueski Worker, Cloudflare, or Instabox. Existing server-mediated Blogger publishing remains available as a separate route; this change does not replace it.

## Identity and authentication

Blueski email/password authentication remains the canonical Blueski member login. It does not grant Google Blogger access and Blueski must never collect a Google password. The member separately grants the Blogger OAuth scope to Google. Before using the access token, the client verifies the returned Google `sub`, verified email, and email address against the Blogger identity already linked to that Blueski member by the canonical account authority. A mismatch aborts before any Blogger write.

The Google access token is held in memory only. It must not be written to localStorage, sessionStorage, IndexedDB, URLs, logs, analytics, or error reports. A short-lived token must be reacquired after reload or expiry.

The public OAuth client ID is configuration, not a client secret. Production must use the registered web OAuth client, exact Blueski origins, and the Blogger API enabled in its Google Cloud project.

## Publishing and duplicate prevention

Blogger's posts.insert endpoint does not accept a server-enforced idempotency key. This route writes a stable operation key into the Blogger Post `customMetaData` field. Before every insert or retry it scans the complete paginated post list for that key. If the scan cannot complete, it fails closed rather than issuing a second insert. The returned Blogger `blog.id` and `post.id` are the canonical source identity.

This protects retries within this direct route, including an ambiguous network timeout after Blogger accepted the insert. It cannot provide a distributed exactly-once guarantee against another independent publisher that does not preserve the same Blueski operation key. For that reason, the composer integration must route one user action through exactly one publishing adapter and retain its operation key until the result is reconciled.

## Unified feed synchronization

Direct reads use Blogger posts.list with the same member-owned blog IDs and Google-authorized identity. Merge rows by immutable `blogId:postId`; use normalized canonical post URL only as a fallback for legacy rows lacking source IDs. Keep existing privacy, follow, block, mute, ranking, moderation, and creator-ownership policy in the canonical feed layer. Do not turn a direct client fetch into a public bypass around those rules.

## Application integration in this branch

The authenticated `/api/me` response now exposes `bloggerOnboarding.googleSubject` only when the linked Google identity has a verification timestamp. The frontend carries that subject and the verified email into the direct route; the browser verifies the newly granted OAuth account against both values before a Blogger operation.

When `VITE_GOOGLE_CLIENT_ID` is configured and the linked identity is available, the composer uses the direct route for published Blogger text posts. It does not fall back to the Worker publisher after a direct attempt has started: an ambiguous failure retains the same local operation key so the user can retry and reconcile rather than risk a second post through another publisher. Drafts and posts with media attachments continue through their existing supported server-mediated path in this revision.

The account panel includes an explicit user-triggered direct synchronization action for the signed-in member's own connected blogs. The returned posts are merged with the existing feed state using Blogger identity and canonical URL de-duplication. This direct read is an owner-side supplemental feed sync; the server-indexed unified feed remains responsible for community-wide posts and existing privacy, follow, block, moderation, and ranking rules.

## Remaining production boundaries

- The authenticated `/api/me` response supplies the existing public Blogger OAuth client ID from the canonical Worker configuration, so no new frontend secret or duplicate client-ID configuration is required. An optional `VITE_GOOGLE_CLIENT_ID` fallback exists for development only. Confirm that the existing Google OAuth client has the exact Blueski web origins authorized; no OAuth client secret belongs in frontend configuration.
- This direct route currently bypasses the Worker for text-post insertion and owner-side post reads. Media upload/registration, drafts, and non-text publishing still use their existing paths; the entire media pipeline is not yet independent.
- Blogger does not provide a server-enforced idempotency key. Metadata preflight plus same-browser Web Locks reduce duplicate risk, but cannot guarantee distributed exactly-once insertion across separate devices or unrelated publishers.
- The direct route has mocked API regression coverage. A controlled real-account Blogger test and latest-head CI results are still required before production enablement.
- No existing account records or Blogger ownership records are migrated or modified by this branch.
