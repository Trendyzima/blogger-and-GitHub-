# Canonical Testagram six-repository ownership

This is the owner-directed six-repository integration scope. Verify exact GitHub owner/name, default branch and current commit before every repository operation. The six repositories form one product through versioned contracts; they are not six competing production runtimes.

## The six authorized core repositories

| Exact repository | Role | Authority and boundary |
|---|---|---|
| [Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | `TESTAGRAM-MAIN` | Sole product/runtime authority: frontend, Cloudflare Worker/D1, member identity, social records, Blogger publishing orchestration, media ownership, feeds, moderation and production release. |
| [Trendyzima/testagram-flutter-client-](https://github.com/Trendyzima/testagram-flutter-client-) | `TESTAGRAM-FLUTTER` | Native mobile UI, navigation, device permissions, local media selection and playback. All product data and media lifecycle operations use Main's public API. No direct D1, Blogger credentials, CDN private origin or separate video backend. |
| [Trendyzima/testagram-api](https://github.com/Trendyzima/testagram-api) | `TESTAGRAM-API-CONTRACTS` | OpenAPI, versioned schemas, Dart/TypeScript SDKs, compatibility rules, immutable source pins and cross-repository CI. Build-time control plane only; not a runtime gateway. |
| [Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) | `TESTAGRAM-ACTIONS-RANK` | GitHub Actions orchestration, immutable source pins and executable cross-repository regression assertions. Not a product runtime or ranking service. |
| [Trendyzima/federation](https://github.com/Trendyzima/federation) | `TESTAGRAM-FEDERATION` | Reusable ActivityPub protocol primitives, serialization, signatures, validation and conformance tests. Main owns actor identity, routes, consent, persistence, visibility and delivery execution. |
| [Trendyzima/cdn-](https://github.com/Trendyzima/cdn-) | `TESTAGRAM-CDN-COMPAT` | Compatibility specifications, delivery fixtures and authorization/range/cache-isolation validation for Blogger-origin media. It must not introduce a competing permanent media store or mandatory byte-proxy runtime. |

## Two supporting / legacy repositories

These repositories remain available for forensic review, source preservation, migration planning and extraction of individually approved components. They are not additional core product runtimes, and their existence does not authorize an independent production deployment.

| Exact repository | Reconciled role | Restrictions |
|---|---|---|
| [Trendyzima/Testagram-backend-](https://github.com/Trendyzima/Testagram-backend-) | Legacy/transition Go backend source, PostgreSQL schema and migration history, native service implementations, and deployment tooling to be inventoried against Main. | Must not independently own production identity, sessions, product API, social records, media authorization or production traffic. Do not run its InstaBox deployment or publish a competing public API as part of the six-repository architecture. Preserve its source and data history; do not delete it. |
| [Trendyzima/Testagram-data-centre-](https://github.com/Trendyzima/Testagram-data-centre-) | Legacy/experimental infrastructure, storage-node, video-processing, notification, realtime and control-plane source to be inventoried for reusable components and operational knowledge. | Its Compose overlays, VPS/InstaBox services, independent media origins, HLS pipeline, database services and public routes are not approved Testagram production dependencies. Do not deploy or connect them to production. Preserve source and data history; do not delete them. |

### Migration rule for supporting repositories

A component may move from either supporting repository into the canonical product only after its owner, data model, API contract, security boundary, operational dependency and migration/rollback path have been documented. The destination must be one of the six core repositories and must pass its own CI plus cross-repository compatibility tests. No database, identity, media or deployment cutover is implied by this document. Never copy production data or secrets during code reconciliation.

## Hosting, automation and AI constraints

- **No VPS is required or permitted as a Testagram production dependency.** Do not provision, retain, target or require an always-on VPS, InstaBox host, self-managed node, Docker Compose server, Caddy host, self-hosted PostgreSQL/object store, or node-agent fleet for the canonical product.
- **GitHub Actions is the automation and orchestration plane:** CI, contract validation, cross-repository checks, scheduled maintenance that fits GitHub Actions limits, release coordination and deployment workflows. Actions runners are execution agents, not a persistent application runtime or user data plane.
- **Google AI is the approved AI platform integration direction.** AI capabilities must be consumed through an explicitly scoped, versioned Main-owned server-side adapter, with bounded timeouts, quotas, privacy filtering, safety controls and graceful unavailability. Provider credentials stay in managed secrets and never enter Flutter, public bundles, logs or repository files. Do not assume an AI model, endpoint, key or feature is configured until verified.
- Main's managed production runtime and approved managed services are the only product runtime dependencies. Any proposed compute, storage, database, queue, realtime or AI provider must be reviewed against this no-VPS rule and the single-runtime ownership model before adoption.
- Legacy deployment files mentioning VPS/InstaBox/Compose/Caddy/node agents are historical source to inventory, not operational instructions. Do not run their deployment workflows, migrate data or destroy old infrastructure as part of this documentation change.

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
11. Supporting/legacy repositories are not runtime dependencies. Their deployment workflows, containers, compose files, databases, DNS records and secrets must not be activated as part of the product without a separately reviewed architecture change.

## Specialization of work across the eight repositories

- **Main:** product UX and web application, sole production Worker/D1 API, authentication and authorization, canonical social data, Blogger account ownership and publishing, feed assembly/ranking execution, moderation, notifications, federation execution, media lifecycle, and production release.
- **Flutter:** Android UX, device permissions, local file selection, client state, typed API consumption, and native playback. No independent identity, Blogger publishing authority, database, media store or privileged service credentials.
- **API:** canonical versioned contracts, route maturity, schemas, event envelopes, Dart/TypeScript SDKs, deprecation policy, immutable source pins and compatibility governance. No gateway or runtime.
- **Actions Rank:** CI orchestration, immutable cross-repository revision pins, feed-quality benchmarks and producer/consumer regression checks. No live product ranking service, data access or product API.
- **Federation:** ActivityPub/WebFinger serialization, parsing, cryptographic protocol primitives and conformance tests. Main owns local actors, public visibility, persistence, inbox/outbox routes and delivery.
- **CDN:** Blogger-origin HTTP compatibility fixtures, range/seek/cache/authorization tests and delivery diagnostics. No canonical binary store, public media API, proxy or HLS service.
- **Backend (supporting):** source archaeology, schema/API/security comparison, migration inventory and extraction of specifically approved reusable Go components. No independent production API or identity authority.
- **Data Centre (supporting):** infrastructure/source inventory, backup and restore evidence, storage-node and media-pipeline assessment, and extraction proposals for individually approved operational components. No independent production database, media origin, video runtime or VPS control plane. GitHub Actions is the orchestration path; Google AI is the approved AI integration direction.

## Safe integration sequence

1. Refresh exact repository identities, default branches and main SHAs.
2. Inspect Main's implementation and tests before changing a producer/consumer.
3. Inventory Backend and Data Centre source, workflows, Compose files, schemas, migration ledgers, data stores, domains and live deployment evidence read-only.
4. Classify every overlapping capability as Main-owned, core-specialist-owned, migration candidate, historical-only or prohibited duplicate runtime.
5. Update the shared API schema and compatibility fixtures with the producer and consumers.
6. Integrate Flutter against the released Main contract; remove/retire incompatible parallel video/media routes only after migration tests.
7. Keep Federation metadata-only and CDN compatibility-only.
8. Update Actions Rank immutable pins only after reviewed changes are merged.
9. Run each repository's CI and cross-repository tests against the same immutable revisions.
10. Verify real member-owned Blogger image/video uploads, web playback, Android playback, privacy denials, synchronization and recovery separately from CI.
11. Deploy only through Main's reviewed release workflow. Never infer production deployment from CI success or a skipped deployment job.

## Production safety

- Do not print, rotate, replace or copy production secrets during routine integration.
- Do not change DNS, OAuth scopes, D1 production data or deployment bindings without a separately reviewed operational plan.
- Do not start, stop, migrate, dual-write or cut over the Backend/Data Centre production data planes as part of a documentation or code audit.
- Never merge stale or duplicate branches blindly. Inspect complete diffs and current-base CI.
- Record missing real-provider/device evidence honestly. Documentation, schema validation and CI are not live acceptance.
