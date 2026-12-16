# Six-repository Testagram integration authority

Status: owner-directed integration branch. This document supersedes older three-repository scope wording for this six-repository workstream.

## Single production runtime and media authority

`Trendyzima/blogger-and-GitHub-` is the sole Testagram product runtime and production authority for `testagram.site` and `www.testagram.site`. It owns the Cloudflare Worker, D1 application records, public API routes, member identity and authorization, social graph, publishing orchestration, media upload coordinator, media ownership/reconciliation, feed hydration and production deployment.

Blogger is the canonical binary host for Testagram-authored public images and videos. Every member publishes to their own Blogger blog using that member's verified Google identity and authorization. D1 stores metadata, owner/blog binding, upload lifecycle, provider IDs, fingerprints, idempotency and verified Blogger references only; it never stores media bytes.

## Six repository roles

| Repository | Exclusive role | Must not own |
|---|---|---|
| blogger-and-GitHub- | Sole runtime, Worker/D1, OAuth, publishing, shared media coordinator | — |
| testagram-flutter-client- | Native UI, device file selection, progress display, API client, Blogger-native playback | API runtime, storage, media ownership |
| testagram-api | OpenAPI contracts, generated SDKs, compatibility and integration CI | Runtime gateway, identity, product database |
| actions-rank | GitHub Actions orchestration, contract assertions, scheduled CI | Runtime, publishing, D1, media binaries |
| federation | ActivityPub protocol library and conformance fixtures | API, identity, inbox/outbox runtime, media storage |
| cdn- | Blogger URL parsing/validation fixtures and delivery compatibility tests only | Independent CDN service, origin, cache, proxy, object storage, upload API |

## One media pipeline

All upload surfaces (composer, profile avatar/cover, replies, pages, marketplace and imports) must call the Main-owned media upload coordinator. No surface may implement its own provider uploader or bypass owner/blog verification.

- Images: bounded MIME/signature validation, Gmail identity equality with the connected Blogger Google identity, member-owned Mail2Blogger address, draft-mode ingestion, exact Blogger draft reconciliation, Blogger-hosted URL verification.
- Videos: metadata-only Blogger draft preparation, member upload through Blogger's native editor, exact post synchronization and native player verification. Do not claim direct Blogger video binary upload through Blogger API v3.
- Publishing: patch and publish the exact verified Blogger draft; do not create a second text-only post. Enforce idempotency and unknown-outcome reconciliation.
- Delivery: validated Blogger CDN URL or Blogger native iframe. Do not rewrite video bytes through Worker or CDN proxies.
- Privacy: never publish private-message or private-community attachments to public Blogger URLs. Those surfaces remain disabled until an independently approved private-storage architecture exists; do not silently fall back to another provider.

## Required cross-repository behavior

Flutter calls only the public Main Worker routes described by the released OpenAPI contract. Testagram API describes those exact routes and generates client types. Actions Rank checks immutable revisions and contract compatibility. Federation receives only verified public Blogger references after Main authorization and consent checks. CDN repository is not deployed as a runtime and cannot store or proxy media.

No VPS, separate Go Backend, Data Centre, object store, second API, Redis, or competing identity provider is part of this six-repository architecture. Existing legacy docs describing those as required services are superseded by this decision and must not be used as deployment instructions.

## Acceptance gates

One owner-bound upload coordinator; all public upload surfaces use it; Google identity equality; photo Mail2Blogger provider acceptance; native Blogger video editor acceptance; exact-post patch/publish; retry/idempotency/reconciliation; D1 metadata-only checks; direct Blogger playback and range/seek; private-media fail-closed tests; Android and web end-to-end tests; six-repository contract CI. A green build is not live provider or production acceptance.
