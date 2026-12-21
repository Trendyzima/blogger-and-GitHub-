# Testagram nine-repository fusion contract

This is the current owner-directed architecture. It supersedes the historical six-, seven- and eight-repository plans below this project and any retired deployment topology.

## Product principle

**Nine repositories; one Testagram product.** Repositories remain independently versioned and tested, but the user sees one unified social ecosystem: microblogging, knowledge and Q&A, short-form video, creator publishing and commerce, private conversations, community context, and ActivityPub federation. The repositories fuse through versioned contracts, immutable source pins, shared Main-owned APIs, cross-repository CI and end-to-end acceptance tests—not by creating nine competing runtimes or a monorepo.

## The nine repositories and their responsibilities

| # | Repository | Purpose | Runtime boundary |
|---:|---|---|---|
| 1 | [blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | Web application, sole production API/Worker, identity and authorization, member-owned Blogger publishing, D1 catalogue, feeds, social features, creator tools, commerce, moderation and production releases | Sole product runtime and source of production truth |
| 2 | [testagram-flutter-client-](https://github.com/Trendyzima/testagram-flutter-client-) | Android/mobile experience, native navigation, secure session bridge, device media selection, video playback, notifications and client state | Client only; consumes Main APIs |
| 3 | [testagram-api](https://github.com/Trendyzima/testagram-api) | OpenAPI, JSON Schemas, event/route contracts, SDKs, compatibility rules, immutable source registry and API governance | Contract authority; no product runtime |
| 4 | [actions-rank](https://github.com/Trendyzima/actions-rank) | GitHub Actions orchestration, cross-repository CI, bounded worker scheduling, resource guardrails and offline ranking evaluation | Automation/control plane only |
| 5 | [federation](https://github.com/Trendyzima/federation) | ActivityPub/WebFinger protocol primitives, serialization and interoperability/conformance tests | Reusable library; Main owns execution, identity and durable federation state |
| 6 | [cdn-](https://github.com/Trendyzima/cdn-) | Media-origin compatibility, HTTP range, cache behavior, metadata and playback conformance tests | Compatibility toolkit; no canonical media store or public runtime |
| 7 | [the-algorithm](https://github.com/Trendyzima/the-algorithm) | Deterministic ranking research, candidate scoring experiments and offline relevance/diversity evaluation | Research/evaluation only; no independent ranking service |
| 8 | [communitynotes](https://github.com/Trendyzima/communitynotes) | Contextual-note methodology, contribution/helpfulness scoring research, consensus and abuse-resistance evaluation | Research/evaluation only; Main owns the product and moderation state |
| 9 | [Testagram-backend-](https://github.com/Trendyzima/Testagram-backend-) | Isolated optional InstaBox worker for bounded, public Blogger video-metadata discovery and reusable ingestion helpers | Temporary metadata worker only; not a second backend, database or media origin |

## Runtime and data ownership

- **Main is the only production runtime** and owns all user identity, authorization, member privacy, D1 records, public API routes, publishing, social graph, feed assembly, moderation and deployments.
- Production domains remain **`blueski.top`, `www.blueski.top` and `api.blueski.top`**. Do not restore `testagram.site` as the production site unless the owner explicitly changes that decision.
- Blogger publishing remains decentralized: each member publishes through their own connected Blogger blog. Preserve each user's existing Google grant, blog ID, post IDs and content ownership. Never centralize publishing under one Testagram Blogger account.
- Flutter is a client; API is a contract; Actions Rank is automation; Federation/CDN are libraries and test suites; Algorithm/Community Notes are offline research; the optional worker is disposable compute. None of these may become another production identity authority or backend.
- Authentication is an established Main-owned system and is outside the video-worker change scope.

## Unified video discovery and playback

1. Main exposes an authenticated internal source endpoint containing at most 20 public, writable, member-owned `blogspot.com` Atom-feed URLs. Custom-domain Blogger blogs remain supported by Main's existing synchronization path and are deliberately not sent to the temporary worker.
2. Actions Rank runs one bounded discovery job hourly or by explicit manual dispatch. Hourly cadence allows InstaBox's default 30-minute idle auto-pause to suspend the machine between jobs, including plans where the idle interval cannot be shortened.
3. The worker scans at most 20 feeds, 100 entries per feed, 1.2 MB per feed and 24 MB total. It emits at most one candidate hint per blog and downloads **zero video bytes**. It has no Google OAuth grants, no durable catalogue and no public service port.
4. Main treats every candidate as untrusted. It independently resolves connected blog ownership, verifies a writable ADMIN/AUTHOR role and public profile, uses the member's existing Blogger grant to re-fetch authoritative content, and writes idempotent metadata to D1. The worker's URL/title/thumbnail fields are never authoritative.
5. D1 and Main APIs remain the durable video catalogue and pagination authority. Existing feed entries remain available if InstaBox is stopped or unavailable. Playback uses the canonical Blogger media source; a temporary worker URL never appears in a public feed.
6. Flutter consumes the same Main feed and playback contract. CDN tests verify HTTP range and playback compatibility. Federation transports eligible public activity references without copying media. Ranking can reorder only Main-authorized candidate IDs. Community Notes adds separately attributed context and never silently edits a source post.

## InstaBox resource and cleanup policy

- Use only the dedicated metadata scanner—not the retired Go API/PostgreSQL/MinIO deployment.
- Before any wake/start, require the read-only InstaBox machine label `testagramRole=video-worker` and auto-pause between 120 and 1,800 seconds; fail closed if either condition is absent. Never update labels automatically because the provider metadata-update API replaces the entire label set.
- Run one bounded container with `--rm`, non-root UID 10001, read-only root, 1 CPU, 512 MiB RAM, 64 PIDs and a 64 MiB temporary filesystem.
- Refuse new work at 80% Docker-disk usage. At the threshold, remove only the exact unused worker base-image tag and re-check; if pressure remains, stop the job. Never run broad Docker prune commands and never delete persistent volumes, databases or user media.
- Keep InstaBox and Main bearer credentials in GitHub Actions secrets. Neither token is passed into the worker container or printed in logs. The worker receives only public feed metadata.
- Respect provider/operator pause and stop intent. No artificial keepalive probes, public worker ports or endless resume loops.
- Main's scheduled Blogger sync remains the fallback and source of truth. A failed worker job cannot delete or hide previously indexed videos.

## Licensing and safe reuse

- `the-algorithm` is AGPL-3.0. Keep it in offline research/evaluation until source-offer and network-copyleft obligations are reviewed and explicitly accepted; do not casually copy or deploy its implementation.
- `communitynotes` is Apache-2.0, but review `THIRD_PARTY_LICENSES` plus model/data asset terms before reusing code, models or datasets.
- Federation and CDN are integrated as pinned protocol/compatibility dependencies, not competing production services.
- Testagram-backend- may reuse only isolated worker logic. Its retired all-in-one VPS/PostgreSQL/MinIO runtime remains excluded.

## Immutable integration pins used by Main CI

- API contracts: `88a88fc9c20a536c8e01b2e0bb1acfd388e9c1bc`
- Actions Rank contract/orchestration: `d12d06f33d6d22ddd87dcdf945eebc30ff602388`
- Federation protocol library: `b9edb345fbe577519bee1c5f4380b424e7629375`
- CDN compatibility suite: `e87cdceea5aade36b9dcd9821977422a5d186923`
- InstaBox worker source: `efd700866d7af69ad7488645b811eec79d54c684`

These are immutable PR integration snapshots, not claims that the PRs have been merged or deployed. Update pins deliberately when a dependency changes and re-run the owning repository's checks.

## Acceptance sequence

Build → integrate → run → fix → verify → merge → deploy → verify production.

Acceptance is evidence-based: README and contract consistency; source-pin integrity; worker and API schema tests; Main ownership/visibility/idempotency tests; CI for each changed repository; Blogger videos appearing, playing and paginating from member-owned blogs; worker shutdown resilience; and production checks on the approved domains. Documentation and PR creation alone do not prove production acceptance.
