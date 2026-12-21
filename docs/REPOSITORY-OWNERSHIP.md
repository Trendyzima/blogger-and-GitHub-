# Canonical Testagram nine-repository ownership

This is the authoritative owner-directed repository boundary for Testagram. Exactly nine repositories participate in the integrated Testagram programme. Only Main owns the target production runtime. They are integrated as one product through versioned contracts, immutable source pins and coordinated GitHub Actions checks—not eight separate production systems.

## The nine integrated repositories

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
| [Trendyzima/Testagram-backend-](https://github.com/Trendyzima/Testagram-backend-) | `TESTAGRAM-BACKEND-MIGRATION-SOURCE` | Ninth repository: legacy Go/PostgreSQL backend source and owner-reported current Instabox VPS workload; inventory and migrate required responsibilities into Main/approved managed services. Not a target runtime. |

## Supporting / legacy repository

`Trendyzima/Testagram-data-centre-` remains a supporting/legacy repository pending responsibility and data reconciliation. Do not delete it or treat it as an independent production system.

- [Trendyzima/Testagram-backend-](https://github.com/Trendyzima/Testagram-backend-)
- [Trendyzima/Testagram-data-centre-](https://github.com/Trendyzima/Testagram-data-centre-)

Their exclusion does not authorize destructive deletion or migration of their historical contents. They are simply outside the approved product architecture.

## One runtime and one authority model

- Main is the only production API/runtime, identity authority, authorization authority and D1 owner.
- Production domains remain `blueski.top`, `www.blueski.top` and `api.blueski.top`.
- No VPS, persistent self-hosted runner, Docker-hosted production service, competing backend, second database or second identity authority in the target architecture. The owner reports the backend repository is currently running on Instabox; verify the actual host state and migrate all required responsibilities before decommissioning it.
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
3. Actions Rank checks immutable commit SHAs, schemas, producer/consumer compatibility, privacy invariants and deterministic feed/notes quality fixtures.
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
