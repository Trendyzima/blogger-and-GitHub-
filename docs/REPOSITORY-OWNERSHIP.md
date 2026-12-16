# Canonical Testagram six-repository ownership

This is the owner-directed six-repository integration scope. Verify exact GitHub owner/name, default branch and current commit before every repository operation. The six repositories form one product through versioned contracts; they are not six competing production runtimes.

## The six authorized repositories

| Exact repository | Role | Authority and boundary |
|---|---|---|
| [Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | `TESTAGRAM-MAIN` | Sole product/runtime authority: testagram.site and www.testagram.site, frontend, Cloudflare Worker/D1, member identity, social records, Blogger publishing orchestration, media ownership, feeds, moderation and production release. |
| [Trendyzima/testagram-flutter-client-](https://github.com/Trendyzima/testagram-flutter-client-) | `TESTAGRAM-FLUTTER` | Native mobile UI, navigation, device permissions, local media selection and playback. All product data and media lifecycle operations use Main's public API. No direct D1, Blogger credentials, CDN private origin or separate video backend. |
| [Trendyzima/testagram-api](https://github.com/Trendyzima/testagram-api) | `TESTAGRAM-API-CONTRACTS` | OpenAPI, versioned schemas, Dart/TypeScript SDKs, compatibility rules, immutable source pins and cross-repository CI. Build-time control plane only; not a runtime gateway. |
| [Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) | `TESTAGRAM-ACTIONS-RANK` | GitHub Actions orchestration, immutable source pins and executable cross-repository regression assertions. Not a product runtime or ranking service. |
| [Trendyzima/federation](https://github.com/Trendyzima/federation) | `TESTAGRAM-FEDERATION` | Reusable ActivityPub protocol primitives, serialization, signatures, validation and conformance tests. Main owns actor identity, routes, consent, persistence, visibility and delivery execution. |
| [Trendyzima/cdn-](https://github.com/Trendyzima/cdn-) | `TESTAGRAM-CDN-COMPAT` | Compatibility specifications, delivery fixtures and authorization/range/cache-isolation validation for Blogger-origin media. It must not introduce a competing permanent media store or mandatory byte-proxy runtime. |

## Canonical ownership and media rules

1. Main is the only public product API runtime and production authority. Its reviewed source and release workflows govern all product behavior.
2. Blogger is the canonical binary host for supported public member images and videos. Every member uses their own connected, authorized Blogger blog; never publish member media into a shared Testagram Blogger account.
3. Main owns upload preparation, provider-specific ingestion, owner/blog checks, idempotency, Blogger draft reconciliation, verification, attachment, synchronization, deletion and visibility policy. D1 stores lifecycle and verified-reference metadata only, never media bytes.
4. Images use the documented member-authorized Mail2Blogger flow. Gmail acceptance is not upload success; the exact draft and Blogger-hosted image must be reconciled and verified.
5. Videos use Blogger's native editor handoff. Main prepares a metadata-only draft; the member completes the binary upload in Blogger; Main synchronizes and verifies the exact post and player/media reference. Do not claim a direct upload or success before provider verification.
6. Web uses HTML5 video for verified direct Blogger CDN video URLs and Blogger's native player for validated `video.g` embeds. Flutter uses its native platform player for direct Blogger CDN URLs and a constrained provider-native web view only when Blogger exposes only its tokenized native player. YouTube is not a required upload, storage, playback or fallback dependency.
7. Blogger-hosted media is public-origin media. Do not attach it to private messages, encrypted conversations, private communities or followers-only content. Such requests fail closed unless a separate private-media architecture is explicitly implemented.
8. CDN compatibility code may validate range, cache and delivery semantics, but Blogger remains canonical. CDN caches are disposable and never count as durable media storage.
9. Federation exports only verified public references and attribution. It never copies, transforms or re-hosts Blogger bytes.
10. Flutter calls Main only. API contracts describe actual Main routes; Actions Rank tests actual producer/consumer behavior; neither creates a second runtime.

## Safe integration sequence

1. Refresh exact repository identities, default branches and main SHAs.
2. Inspect Main's implementation and tests before changing a producer/consumer.
3. Update the shared API schema and compatibility fixtures with the producer and consumers.
4. Integrate Flutter against the released Main contract; remove/retire incompatible parallel video/media routes only after migration tests.
5. Keep Federation metadata-only and CDN compatibility-only.
6. Update Actions Rank immutable pins only after reviewed changes are merged.
7. Run each repository's CI and cross-repository tests against the same immutable revisions.
8. Verify real member-owned Blogger image/video uploads, web playback, Android playback, privacy denials, synchronization and recovery separately from CI.
9. Deploy only through Main's reviewed release workflow. Never infer production deployment from a green test.

## Production safety

- Do not print, rotate, replace or copy production secrets during routine integration.
- Do not change DNS, OAuth scopes, D1 production data or deployment bindings without a separately reviewed operational plan.
- Never merge stale or duplicate branches blindly. Inspect complete diffs and current-base CI.
- Record missing real-provider/device evidence honestly. Documentation, schema validation and CI are not live acceptance.
