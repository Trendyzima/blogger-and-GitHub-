# Testagram eight-repository integration

This repository remains the sole production product runtime and source of truth.

## Eight-repository ownership
1. `Trendyzima/blogger-and-GitHub-` — product UI, Cloudflare Worker/D1, identity, authorization, social graph, feeds, publishing, media verification, production APIs and deployment.
2. `Trendyzima/testagram-flutter-client-` — Android client; consumes Main's contracted APIs.
3. `Trendyzima/testagram-api` — canonical OpenAPI, schemas, SDKs, route inventory and compatibility policy; no runtime.
4. `Trendyzima/actions-rank` — GitHub Actions CI, cross-repository compatibility and offline ranking evaluation; no runtime.
5. `Trendyzima/federation` — ActivityPub/WebFinger protocol library and conformance fixtures; Main owns production endpoints and state.
6. `Trendyzima/cdn-` — Blogger-origin compatibility, byte-range and cache-isolation fixtures; no storage origin or API.
7. `Trendyzima/the-algorithm` — ranking algorithms, feature research and deterministic evaluation components; no Docker/VPS service or production endpoint. Main executes approved ranking logic in its existing Worker runtime.
8. `Trendyzima/communitynotes` — community-note contribution/scoring research and offline evaluation; Main owns product records, identity, permissions, moderation and UI.

## Runtime and ownership invariants
- Main is the only production API/runtime and D1 authority. Production domains remain blueski.top, www.blueski.top and api.blueski.top.
- No VPS, always-on self-hosted runner, Docker-hosted production service, second backend, competing database or second identity authority.
- GitHub Actions is automation/orchestration only; scheduled work must tolerate delays and failures.
- Google AI is called only from approved Main-side server capabilities; never expose provider keys to clients or send private feed history, tokens, emails or private content to evaluation repositories.
- Each member publishes Blogger content through their own connected Blogger blog. Preserve existing blog IDs, post IDs, grants and ownership. Blogger remains canonical for Blogger-published public media bytes.
- Authentication and existing session/OIDC behavior are protected. No auth migration is part of this integration.
- Ranking is advisory: Main retrieves and authorizes candidates, applies blocks/mutes/privacy/moderation, then validates ranker output against submitted IDs and reapplies authorization.
- Community Notes never silently edits source posts. Notes, ratings, status, appeals and audit history are separate records; consensus is not a substitute for moderation or legal review.
- Federation is opt-in and exports only eligible public content. Main remains responsible for actor identity, visibility, blocks, deletion and delivery queues.
- No fabricated engagement, notes consensus, ranking quality, provider success or production acceptance.

## Integration sequence
1. API contract and eight-repository registry.
2. Main-owned adapters and bounded data contracts for ranking and notes.
3. Deterministic fixtures and offline evaluation in Actions Rank.
4. Flutter consumes only reviewed Main API contracts.
5. Federation and CDN compatibility suites run against Main-owned behavior.
6. Merge each repository PR only after its own CI and cross-repository compatibility checks pass.
7. Deploy only from Main's approved GitHub Actions workflow; verify live domains and provider-backed behavior.

The two excluded projects `Testagram-backend-` and `Testagram-data-centre-` are not members of this architecture and must not be reintroduced as production runtimes.
