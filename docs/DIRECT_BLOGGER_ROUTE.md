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

## Important limitation

This module is the isolated direct Blogger transport and its duplicate-safe primitives. It is not yet wired into the composer, account settings, or global feed loader. Those integrations must be completed only after the production OAuth client ID and exact linked-identity response contract are confirmed, and after a route-selection lock ensures a post is not submitted to both the direct and Worker publishers. No database migration, production configuration change, deployment, or legacy account modification is part of this branch.
