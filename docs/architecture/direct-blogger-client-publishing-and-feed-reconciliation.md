# ADR: Direct client-to-Blogger publishing and decentralized feed reconciliation

**Status:** Proposed implementation contract; this document does not claim that the route is implemented or production-enabled.
**Date:** 2027-01-01

## Objective

Add a second publishing and synchronization route in which a member's browser or mobile client communicates directly with Google's Blogger API. The publish request and post body must not traverse the Blueski Cloudflare Worker or the legacy Instabox VPS. Preserve each member's own Blogger blog as the publication authority.

This route is independent of the existing Worker-mediated Blogger publisher. It is not a replacement for the current route until parity, identity binding, feed reconciliation, and failure recovery are demonstrated.

## Identity and authorization boundaries

1. Blueski email/password authenticates the Blueski member only. The existing email/password implementation is a Blueski credential, not a Google credential.
2. The member separately authorizes Blogger through Google's OAuth 2.0 consent screen for the Blogger API scope. Never collect, proxy, or store a Google password.
3. The Google OAuth grant is linked to the already-authenticated canonical Blueski user ID through a short-lived, one-time, state-bound authorization transaction. A separate Google account may own the Blogger blog; this is already an accepted product behaviour. Verify the Google ID token and the granted Blogger scope, then verify ADMIN/AUTHOR permission for each destination blog.
4. The direct client receives only a short-lived Google access token, held in memory for the publishing operation. Never persist the Google access token or refresh token in localStorage, IndexedDB, logs, analytics, URLs, or feed records. A browser restart requires a fresh Google authorization. If durable background publishing is required later, that is a separate explicitly authorized server-side capability.
5. Email/password sign-in must not silently create or replace a Blogger connection. The existing canonical identity authority remains the Blueski user ID. OAuth grants, blog ownership, and post ownership are linked to that ID, not to email-string equality.

## Direct publish protocol

1. The composer obtains a Google access token using the approved public OAuth client configuration and a user gesture. The access token is scoped to Blogger and short-lived.
2. The client resolves the selected blog ID from the member's verified connected-blog list and confirms the caller has a writable role. Never accept a blog ID merely because it appears in client storage.
3. Before sending, the client creates a stable publish operation ID and persists the operation state locally. The operation ID must be reused for retries of the same payload; changing the payload requires a new operation ID.
4. The client calls `https://www.googleapis.com/blogger/v3/blogs/{blogId}/posts/` directly with `POST`, the access token, and the Blogger post resource. Draft publication uses Blogger's documented draft parameter. The browser must never send the post body to the Blueski Worker as a fallback.
5. A confirmed Blogger response supplies the canonical Blogger post ID and URL. The client stores a local receipt and immediately refreshes the relevant Blogger feed. On a timeout or lost response, mark the operation **outcome unknown**; do not blindly issue another create request. Reconcile against Blogger first.
6. The UI must distinguish `published`, `draft`, `authorization_required`, `retryable`, and `outcome_unknown`. A local success toast is forbidden until Blogger confirms creation or reconciliation proves the post exists.

## Idempotency and no-duplicate contract

Blogger's create endpoint is not assumed to provide an idempotency-key contract. Therefore:

- The canonical external identity is `(provider='blogger', blog_id, blogger_post_id)`. The canonical URL is stored as a secondary stable identifier, not the only deduplication key.
- Every ingestion path (direct client refresh, existing Worker sync, WebSub wake-up, scheduled reconciliation, and any future import) must upsert the same canonical key. It must never create a second feed row for the same Blogger post.
- The sync layer must not use title-only or content-only matching as identity; creators may intentionally publish identical content more than once.
- Before retrying an operation whose create response was lost, reconcile the target blog for the original operation marker. The marker format and Blogger round-trip preservation must be proven against Blogger API behaviour before enabling automatic retries. Until then, keep the operation in `outcome_unknown` and offer a safe manual reconciliation path rather than risk duplicate publication.
- When the canonical post is already in the unified index, update its source metadata and timestamps idempotently; do not append a second copy.
- Merge duplicate feed rows only when the provider identity proves they refer to the same Blogger post. Do not collapse distinct posts simply because content hashes match.

## Direct read and unified feed contract

- The direct route reads the public Blogger Atom feed or Blogger API for the selected member-owned blog directly from the client. It can immediately surface a just-published post without waiting for a Worker ingestion cycle.
- Feed pages are merged by canonical Blogger identity and then sorted/ranked under the existing feed privacy, following, moderation, and creator-ownership rules.
- Public Blogger reads do not require a Google access token. Private/restricted blog content must never be fetched or exposed unless the member's authorization and audience policy explicitly permit it.
- A client-only direct route can immediately refresh blogs already known to that client. It cannot, by itself, discover every Blueski member's blog or provide a globally complete server-side Explore/search index. A globally complete unified feed still needs a decentralized source directory or an independent reconciliation/index service. That service must not be Cloudflare Worker or Instabox for this route; evaluate a GitHub Actions/static-feed directory or client-side followed-source discovery as a separately bounded component. Do not claim global completeness until this directory problem is solved.
- Existing Worker/WebSub ingestion may remain as a parallel ingestion source during rollout, but it must be optional for direct publishing and must converge on the same canonical dedupe key.

## Security and resilience

- Restrict OAuth scopes to the minimum required Blogger API scope. Use state/nonce and PKCE where supported by the selected Google OAuth client type; verify exact redirect URI and allowed origins.
- Do not place access tokens in query strings, referrers, crash reports, telemetry, or browser persistence.
- Treat Blogger HTML as untrusted input. Reuse the existing safe post markup and media URL policy before rendering.
- Enforce creator ownership, writable blog role, privacy and moderation rules at the unified-feed boundary.
- Handle Google 401 by requesting a fresh user-authorized token; handle 403/quota errors with bounded backoff and clear user messaging. Never fall back to a Worker publish request without an explicit user choice.
- The route must continue to function when Cloudflare API endpoints and the Instabox VPS are unavailable. It still depends on Google Blogger and on the frontend's hosting/network path.
- Do not change, migrate, or rewrite existing member accounts, connected Blogger grants, or Blogger posts.

## Rollout and acceptance gates

1. Add the direct OAuth client configuration without exposing a client secret. Validate the exact Google OAuth application type, origins, redirect URIs, Blogger scope, and consent-screen state.
2. Implement and test direct Blogger API create/read operations using a dedicated test blog owned by a test account. Do not test against real member blogs.
3. Prove marker round-trip behaviour and uncertain-outcome recovery before automatic retry is enabled.
4. Add canonical `blog_id + post_id` uniqueness to every ingestion writer and prove concurrent direct-refresh/WebSub/Worker ingestion yields exactly one feed row.
5. Add client feed merging and test pagination overlap, reordered pages, edited posts, deleted posts, identical-but-distinct posts, and duplicated delivery.
6. Demonstrate that publish and immediate feed refresh still work with the Blueski API/Worker and Instabox endpoints blocked.
7. Keep the existing route available until the direct path passes the full contract. No production OAuth configuration, schema migration, deployment, or cutover is authorized by this ADR alone.

## Existing implementation facts that this ADR builds on

- Blueski already has a first-party email/password authentication implementation. It authenticates the Blueski account and is distinct from Google Blogger authorization.
- Existing Blogger OAuth is session-bound and stores encrypted refresh credentials server-side. Existing Blogger synchronization and WebSub ingestion are Worker-mediated.
- The current native text-post route is separate from Blogger publishing. Do not route Blogger-owned posts through native Testagram storage; they must retain the creator's Blogger canonical identity.
- The current public feed merges Blogger and native Testagram content. The direct Blogger path must preserve that envelope and its existing privacy and moderation boundaries.
