# Testagram ActivityPub runtime

## Current production ownership

- The sole Testagram runtime is the Cloudflare Worker and D1 in `Trendyzima/blogger-and-GitHub-`.
- The production API custom domain is `https://api.blueski.top`; the web application origin is `https://blueski.top`.
- `Trendyzima/federation` is a pinned ActivityPub protocol library and conformance suite, not a separate service.
- Main owns local account identity, authorization, actor records, publishing, social state and public media references.
- Blogger remains each creator's canonical public media host. Federation distributes signed public references and activities; it never copies or re-hosts Blogger media bytes.
- No VPS, separate federation API, CDN byte relay, R2/B2 public media store or competing identity database is permitted.

## Public WebFinger route ownership gate

The public route handoff must be a separate, reviewed Cloudflare change after protocol acceptance and a fresh read-only inventory confirms the current route owner.

## Public handle and actor identity

The canonical public handle domain is `blueski.top`. Main's Worker accepts both the API-host alias and the public Blueski handle domain in WebFinger parsing while preserving the exact requested `acct:` subject. Stable ActivityPub actor IDs remain immutable URLs on the API Worker:

- Public handle: `acct:username@blueski.top`
- API-host alias: `acct:username@api.blueski.top`
- Stable actor URL: `https://api.blueski.top/ap/actors/{immutable-user-id}`
- API-host WebFinger: `https://api.blueski.top/.well-known/webfinger`

The public WebFinger route on `blueski.top/.well-known/webfinger` and `www.blueski.top/.well-known/webfinger` has **not** been handed to this Worker. Do not add or overwrite either Cloudflare route until a fresh read-only route inventory identifies the current owner and a separate reviewed handoff is prepared. The Worker custom domain `api.blueski.top` is independent of that apex route.

The legacy `testagram.site` domain is not the canonical public handle origin. Do not reintroduce it as an identity fallback or public link.

## Current deployed Worker evidence

The 18 December 2026 production release deployed Worker version `e33bb36a-fe3f-41d8-9c54-7926ef9dc99e` to `api.blueski.top`. GitHub Actions verified:

- Required production D1 social and mobile OAuth schemas.
- Worker custom-domain attachment and enabled state.
- Required Blogger OAuth and application-crypto secrets.
- The deployed `DB` binding points to the existing `flixnet-social` D1 database.
- Exactly one `*/5 * * * *` Cron Trigger is configured.

The deployment then stopped at live federation interoperability: the remote Mastodon actor endpoint returned HTTP 401. Subsequent publishing, OAuth and public/protected API smoke steps were skipped by the workflow's fail-fast behavior. This is not a successful full release acceptance. The follow-up smoke change adds a descriptive User-Agent, follows legitimate actor-document redirects, and includes bounded response-body diagnostics; it must pass against the real remote endpoints before federation is considered accepted.

## Protocol and safety requirements

- A member must explicitly enable public federation. New accounts default to disabled; private profiles cannot enable public federation.
- WebFinger requests use `application/jrd+json`; actor, followers and outbox responses vary on `Accept`.
- Actor IDs are stable and must not change when a username changes.
- Inbox POSTs require ActivityPub media types and valid HTTP signatures before persistence.
- Remote account discovery is bounded, rate-limited and moderation-aware.
- Unknown actor and WebFinger requests must not disclose private account data.
- Federation conformance tests use immutable source pins and do not introduce a second runtime.

## Release acceptance

A federation release is accepted only when all of the following pass:

1. API Worker health and capabilities return the expected service identity.
2. API-host WebFinger returns JRD with correct subject and immutable actor ID.
3. NodeInfo 2.0 is reachable and reports the expected protocol capabilities.
4. Inbox rejects unsupported media types and unsigned ActivityPub activities before persistence.
5. Known public Mastodon and Misskey WebFinger resources resolve to public actor documents, and Main resolves those same actors consistently.
6. A real Testagram member can publish and discover only the public activities they have authorized.
7. The public Blueski WebFinger route has a separately reviewed Cloudflare route handoff after its current owner is verified.

A passing Worker upload, local protocol unit test, or API-host WebFinger response alone does not establish full federation acceptance.
