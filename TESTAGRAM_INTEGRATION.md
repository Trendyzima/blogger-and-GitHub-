# Testagram ten-repository integration

This repository remains the sole production product runtime and source of truth. The ten integrated repositories communicate through the contract-driven fusion mesh documented in [REPOSITORY_FUSION_MESH.md](docs/REPOSITORY_FUSION_MESH.md). The mesh is a versioned, read-only compatibility and orchestration fabric; it does not create ten runtimes or duplicate product state. `Testagram-data-centre-` is an auxiliary conformance repository outside the authoritative ten and is not a platform organ or runtime.

## Exactly ten authoritative integrated repositories

1. `Trendyzima/blogger-and-GitHub-` — product UI, Cloudflare Worker/D1, identity, authorization, social graph, feeds, publishing, media verification, production APIs and deployment.
2. `Trendyzima/testagram-flutter-client-` — Android client; consumes Main's contracted APIs.
3. `Trendyzima/testagram-api` — canonical OpenAPI, schemas, SDKs, event envelopes, route inventory and compatibility policy; no runtime.
4. `Trendyzima/actions-rank` — GitHub Actions orchestration, cross-repository compatibility and offline ranking evaluation; no runtime.
5. `Trendyzima/federation` — ActivityPub/WebFinger protocol library and conformance fixtures; Main owns production endpoints and state.
6. `Trendyzima/cdn-` — Blogger-origin compatibility, byte-range and cache-isolation fixtures; no storage origin or API.
7. `Trendyzima/the-algorithm` — ranking algorithms, feature research and deterministic evaluation components; no standalone production service.
8. `Trendyzima/communitynotes` — community-note contribution/scoring research and offline evaluation; Main owns product records, identity, permissions, moderation and UI.
9. `Trendyzima/Testagram-backend-` — bounded temporary video-feed metadata staging and signed Route 1 Blogger publishing relay, plus narrowly allowlisted continuity journal support; not a general backend, permanent media origin, identity authority or second database. Main independently validates and owns durable product state.
10. `Trendyzima/federated-content` — ActivityPub protocol implementation and conformance source integrated through Main; no independent product runtime, identity authority, product database or public application traffic.

## Runtime and ownership invariants

- Main is the only production API/runtime and D1 authority. Production domains remain `blueski.top`, `www.blueski.top` and `api.blueski.top`.
- The VPS provides two bounded, non-authoritative lanes: temporary video-feed metadata staging and the signed Route 1 Blogger publishing relay. Route 1 requires Main admission, Access plus HMAC authentication, durable idempotent receipts, bounded 10,000-record/30-day state, and no stored access tokens, post bodies, cookies or media bytes. It is disabled by default until live member-owned Blogger acceptance is verified. Route 2 bypasses the VPS for the provider call but retains Main admission, the same Blogger idempotency key and canonical Main receipt reconciliation. Neither route bypasses Blogger quota or replays ambiguous provider outcomes. Blogger remains the canonical origin for member-published public media.
- GitHub Actions is the repository communication/orchestration plane; checks are read-only by default and must tolerate delays and failures.
- Google AI is called only from approved Main-side server capabilities; never expose provider keys to clients or send private feed history, tokens, emails or private content to evaluation repositories.
- Each member publishes Blogger content through their own connected Blogger blog. Preserve existing blog IDs, post IDs, grants and ownership.
- Authentication and existing session/OIDC behavior are protected. No auth migration is part of repository communication.
- Ranking is advisory: Main retrieves and authorizes candidates, applies blocks/mutes/privacy/moderation, validates ranker output against submitted IDs and reapplies authorization.
- Community Notes never silently edits source posts. Notes, ratings, status, appeals and audit history are separate records; consensus is not a substitute for moderation or legal review.
- Federation is opt-in and exports only eligible public content. Main remains responsible for actor identity, visibility, blocks, deletion and delivery queues.
- No secrets, private user content, raw behavioral histories or production database credentials are included in cross-repository events.

## Communication and release sequence

1. API publishes versioned contracts and event envelopes at immutable commits.
2. Main and each client/library consume only reviewed contract versions.
3. A repository change triggers local CI and read-only checks in its direct dependants.
4. Actions Rank aggregates compatibility results by correlation ID and exact source SHA.
5. Main's release gate requires all mandatory compatibility checks; a missing result is pending/blocked, never a pass.
6. Production deployment remains a separately approved Main workflow.

See [REPOSITORY_FUSION_MESH.md](docs/REPOSITORY_FUSION_MESH.md) for the topology, message envelope, delivery guarantees, trust boundaries and staged implementation plan.
