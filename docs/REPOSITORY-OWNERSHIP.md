# Canonical Testagram ten-repository ownership

This is the authoritative owner-directed repository boundary for Testagram. Exactly ten repositories own the platform's product, client, contract, protocol, evaluation and bounded worker responsibilities. `Trendyzima/federated-content` is the tenth authoritative organ. `Trendyzima/Testagram-data-centre-` is auxiliary read-only conformance support outside the ten and is not a mesh receiver. Main owns the sole production runtime and D1 authority.

## The ten authoritative integrated repositories

| Repository | Role | Ownership boundary |
|---|---|---|
| [Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | `TESTAGRAM-MAIN` | Sole product/runtime authority: web app, Cloudflare Worker/D1, identity, authorization, social graph, product APIs, publishing, feeds, media lifecycle and production deployment. |
| [Trendyzima/testagram-flutter-client-](https://github.com/Trendyzima/testagram-flutter-client-) | `TESTAGRAM-FLUTTER` | Native Android/mobile client; consumes reviewed Main APIs only. |
| [Trendyzima/testagram-api](https://github.com/Trendyzima/testagram-api) | `TESTAGRAM-API-CONTRACTS` | Canonical OpenAPI, schemas, route inventory, SDKs, versioning, immutable source pins and compatibility gates. No runtime gateway. |
| [Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) | `TESTAGRAM-ACTIONS-RANK` | GitHub Actions orchestration, cross-repository CI and offline deterministic evaluation. No product runtime. |
| [Trendyzima/federation](https://github.com/Trendyzima/federation) | `TESTAGRAM-FEDERATION` | ActivityPub/WebFinger protocol primitives and conformance. Main owns production routes, actors, consent, persistence and delivery. |
| [Trendyzima/cdn-](https://github.com/Trendyzima/cdn-) | `TESTAGRAM-CDN-COMPAT` | Blogger-origin delivery compatibility fixtures and authorization/range/cache-isolation tests. No canonical storage or separate API. |
| [Trendyzima/the-algorithm](https://github.com/Trendyzima/the-algorithm) | `TESTAGRAM-ALGORITHM` | Ranking research, deterministic ranking components and offline evaluation. No standalone Docker/VPS service or production endpoint. |
| [Trendyzima/communitynotes](https://github.com/Trendyzima/communitynotes) | `TESTAGRAM-COMMUNITY-NOTES` | Community context, notes/rating/scoring research and offline evaluation. Main owns product records, permissions, moderation, appeals and APIs. |
| [Trendyzima/Testagram-backend-](https://github.com/Trendyzima/Testagram-backend-) | `TESTAGRAM-VIDEO-INGESTION-SOURCE` | Bounded metadata-only Blogger video-feed ingestion/staging worker; no general backend or media origin. |
| [Trendyzima/federated-content](https://github.com/Trendyzima/federated-content) | `TESTAGRAM-FEDERATED-CONTENT` | Go reference implementation for signed ActivityPub inbox/outbox processing and delivery-state conformance; no independent production runtime or local identity authority. |

## Auxiliary conformance support outside the ten

`Trendyzima/Testagram-data-centre-` is outside the authoritative ten. It may supply read-only lifecycle/recovery conformance fixtures, but it is not a platform organ or mesh receiver. Its defined auxiliary role is:

- Preserve historical media/video/realtime infrastructure source for forensic comparison; do not delete its source or migration history.
- Supply optional read-only data-lifecycle and recovery conformance fixtures when explicitly referenced by a reviewed contract; it has no authoritative mesh receiver slot.
- Run read-only architecture-boundary checks that keep its standalone PostgreSQL/B2/R2 media service, FFmpeg/HLS video platform, node agents and historical realtime Worker out of production.
- Supply reference material only. Any compatible capability must first be redesigned as a Main-owned versioned contract and implemented in the appropriate core repository.

Its standalone media and video services are explicitly archive-only; the obsolete realtime Worker route has been removed. Data Centre has no production API, database, identity/session authority, durable media origin, client-facing SDK, or deployment authority. Do not delete the repository or treat it as an independent production system.

## One runtime and one authority model

- Main is the only production API/runtime, identity authority, authorization authority and D1 owner.
- Production domains remain `blueski.top`, `www.blueski.top` and `api.blueski.top`.
- No general-purpose VPS backend, persistent self-hosted runner, Docker-hosted product service, competing backend, second database or second identity authority. The only approved VPS workload is the bounded Blogger video-feed metadata worker from repository nine: four-hour maximum scratch TTL, immediate deletion after Main acknowledgment, hard byte/file quotas, no video binaries, no OAuth secrets and no federation. The owner reports an existing Instabox workload; inspect its actual processes, data, traffic and provider limits before replacing or cleaning anything.
- GitHub Actions is the automation/orchestration plane. Scheduled jobs must tolerate delay and failure; they are not application runtimes.
- Google AI is called only through approved server-side Main adapters. Never expose provider keys to clients or export private feed history, tokens, email or private content to evaluation workflows.
- Algorithm components are promoted into Main only after bounded-resource review, deterministic tests and safe fallback verification. Main retrieves and authorizes feed candidates before ranking and reapplies authorization afterward.
- Community Notes are separate contextual records with contributor attribution, rating history, consensus explanations, appeals and auditability. Notes never silently rewrite source posts and never bypass moderation.
- Federation is opt-in and exports only eligible public content. Main enforces privacy, blocks, deletion, moderation and stable actor identity.
- Each member publishes through their own connected Blogger blog. Preserve existing blog IDs, post IDs, grants and ownership. Public Blogger media bytes remain at the member's Blogger origin; private/encrypted content must not use public Blogger media.
- Flutter consumes Main APIs. API owns contracts, not runtime. CDN owns compatibility tests, not storage. Actions Rank owns CI/evaluation, not production data or serving.

## Cross-repository integration and release

1. API registry and OpenAPI define each reviewed contract, including ownership, auth, visibility, error and compatibility semantics.
2. Producer changes are implemented in Main or the relevant protocol/research library; consumer changes are coordinated in Flutter or other approved consumers.
3. Actions Rank checks immutable commit SHAs, schemas, producer/consumer compatibility, privacy invariants and deterministic feed/notes quality fixtures. Its ten-node mesh sweep validates the exact ten authoritative repositories, including federated-content; acknowledgments remain metadata-only CI evidence.
4. Each repository runs its own CI. A green documentation-only check is not evidence that a product feature is implemented.
5. Main alone deploys the production webapp and Worker through its approved GitHub Actions workflow.
6. Production acceptance requires live verification of the actual feature and provider behavior; source inspection or a successful build alone is insufficient.

## Protected invariants

- Do not alter working Google authentication/OIDC/session flows as part of unrelated integration.
- Do not reassign Blogger ownership or replace existing blog/post identifiers.
- Do not create another public API, media store, video service, database, or production runtime.
- Do not ship UI-only mock features as complete.
- Do not fabricate engagement, ranking quality, community consensus, provider success or production acceptance.
- Cross-repository release dependencies use immutable commit SHAs, least-privilege permissions and explicit compatibility tests.
