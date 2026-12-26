# Testagram ten-node fusion mesh (nine core repositories + one supporting repository)

## Purpose

The ten integrated repositories form one product through a contract-driven spider mesh: nine core product/integration repositories plus the supporting Data Centre repository. The mesh is a communication and verification topology, not a distributed application runtime. It connects repository owners through immutable source pins, versioned contracts, CI fan-out, and machine-readable compatibility results.

## Current verified implementation state — 2026-12-26

- The canonical API registry and Actions Rank fusion sweep contain ten nodes: nine core repositories plus `Trendyzima/Testagram-data-centre-` as a supporting data-lifecycle and migration-conformance node.
- The latest ten-node sweep after the Flutter and Actions Rank merges passed all ten repository-verification jobs. Actions Rank commit `80a1c18628a2deb7a770da3d6da7578149182164` is the event-publisher correction that completed the ten-node event contract.
- Existing ledger receiver adapters remain pinned to the shared immutable Actions Rank verifier `3938c8377da6b06771a431e5663e74afd8bc4144` for reconciliation; Data Centre's adapter correction merged in PR #178, and the matching ten-node sweep expectation merged in PR #265. The new push-triggered CI path is separate: Main hosts the reusable workflow and pins the immutable mesh-node verifier at `26d908dc6847866c2f74544be9cb34950b9da9f5`. Actions Rank does not host a local runtime orchestrator.
- Read-only reconciliation run `51633000014` verified two controlled events: `5e4670a3-09e3-4425-af24-438b44161a51` (digest `d069f78590479d6169234e0f612d1ef46a7b0bb5866e798532990fe802f7f968`) and `f3b9c1a4-7e26-4d85-9a31-6c0e2f8b4d57` (digest `9c4e63f09db83fd0cee8566992c87f3b17ab6bedfc8994e2d5aacd3984d389b6`). Both reconciled 10/10 accepted receipts, 0 missing, 0 conflicts and no repository fetch failures.
- Main hosts the reusable `.github/workflows/blueski-event-orchestrator.yml` workflow and Main pushes trigger it directly. All nine non-Main push-caller adapters are merged: Actions Rank (#277), Flutter (#292), API (#402), Federation (#77), CDN (#189), Algorithm (#64), Community Notes (#28), video staging (#756) and Data Centre (#181). Each invokes the immutable Main reusable workflow on pushes to its default branch. The Main push run and all nine non-Main producer runs each passed all 11 jobs: privacy-minimized event-envelope validation plus verification of all ten repositories. The smoke workflow also exercises the reusable workflow on PRs.
- The reusable workflow uses Actions Rank's immutable event verifier at `26d908dc6847866c2f74544be9cb34950b9da9f5`, caps each ten-node matrix at two concurrent jobs and applies per-job timeouts to protect GitHub Actions capacity. Actions Rank remains contract-only/offline evaluation; it does not host a duplicate runtime workflow. Its v110 contract now identifies `blueski-core` as the production metadata database.
- Event envelopes contain only schema version, event ID/type, producer, immutable source commit, contract version, timestamp and correlation ID. Optional payload references are opaque `blueski:` metadata IDs only; media URLs, data URIs, binary payloads and private user data are rejected.
- The push-triggered reusable workflow is repository CI only. It does not receive or dispatch per-member likes, views, posts, follows, comments, messages or notifications. It performs no production D1 writes and does not provision Cloudflare storage.
- This remains verified CI/control-plane integration, **not a production runtime event bus**. Existing ledger receivers continue polling the metadata-only ledger on a schedule (nominally every 15 minutes) as a recovery/reconciliation path; delivery is eventual and GitHub schedule delays are possible. No cross-repository event can deploy production or mutate D1.
- Production event-transport activation remains disabled pending accepted retention/archival behavior and a separate security/activation review. The Main-to-Actions Rank aggregate-only feed-ranking signal is a separate product workflow and must not be described as mesh runtime transport.

**Two hubs, one product:** Main owns product behavior and production state, including the reusable GitHub event orchestrator. `testagram-api` owns the canonical interface and event-contract definitions. Actions Rank supplies the pinned read-only event verifier and offline evaluation. None duplicates Main's runtime authority.

## The ten integration nodes (nine core + one supporting)

| Node | Repository | Owns | Publishes to the mesh |
|---|---|---|---|
| Main | `Trendyzima/blogger-and-GitHub-` | Sole webapp, Worker, D1, identity, authorization, publishing, feeds, moderation, release authority and reusable GitHub event orchestrator | API implementation evidence, runtime contract, compatibility results and ten-node push verification |
| Flutter | `Trendyzima/testagram-flutter-client-` | Android/native client and client state | API compatibility feedback and client conformance results |
| API | `Trendyzima/testagram-api` | OpenAPI, schemas, SDKs, event envelopes, versioning and compatibility policy | Immutable API/event contract releases |
| Actions Rank | `Trendyzima/actions-rank` | Contract verifier, immutable source pins, CI validation and offline evaluation; no duplicate runtime workflow | Pinned event verifier, deterministic evaluation reports and compatibility contract |
| Federation | `Trendyzima/federation` | ActivityPub/WebFinger protocol primitives and conformance fixtures | Versioned protocol package and conformance evidence |
| CDN compatibility | `Trendyzima/cdn-` | Blogger-origin playback/range/cache compatibility fixtures | Compatibility results; never a media origin |
| Algorithm | `Trendyzima/the-algorithm` | Ranking research and deterministic offline components | Reviewed evaluation inputs; no production service |
| Community Notes | `Trendyzima/communitynotes` | Notes/scoring research and offline evaluation | Reviewed methodology/evaluation outputs; no product database |
| Video staging | `Trendyzima/Testagram-backend-` | Bounded temporary video-feed ingestion/staging lane only | Untrusted candidate metadata and short-lived staging references |
| Data Centre | `Trendyzima/Testagram-data-centre-` | Supporting data-lifecycle, migration, retention, deletion, recovery, privacy and resource-boundary conformance | Infrastructure inventory and conformance evidence; no production runtime or durable media authority |

The ten-node integration list is exact. The first nine entries are the core product/integration set; Data Centre is the tenth supporting node. `federated-content` is a content domain, not an additional repository.


## Spider topology and communication paths

```mermaid
flowchart TD
  API[testagram-api<br/>contracts and event schemas]
  MAIN[Main<br/>sole product runtime]
  CI[Actions Rank<br/>CI and offline evaluation]
  FL[Flutter<br/>Android client]
  FED[Federation<br/>protocol library]
  CDN[CDN compatibility<br/>Blogger playback fixtures]
  ALG[The Algorithm<br/>offline ranking research]
  NOTES[Community Notes<br/>offline notes research]
  VIDEO[Backend repo<br/>bounded video staging]
  DATA[Data Centre<br/>data lifecycle and migration conformance]

  API <--> MAIN
  API --> FL
  API --> CI
  API --> FED
  API --> CDN
  CI <--> MAIN
  CI <--> FL
  CI <--> FED
  CI <--> CDN
  CI <--> ALG
  CI <--> NOTES
  MAIN <--> FED
  MAIN <--> CDN
  MAIN --> VIDEO
  ALG --> CI
  NOTES --> CI
  VIDEO --> MAIN
  CI <--> DATA
  DATA --> CI
```

The diagram represents contract and verification relationships. It does not authorize direct database access, runtime-to-runtime calls, or unreviewed code copying.

### Required communication paths

1. **Main ↔ API:** Main implements reviewed API/event contracts; API checks route/schema compatibility. A contract release is pinned by immutable commit SHA.
2. **Main ↔ Flutter:** Flutter consumes generated/reviewed Main API contracts. Client conformance feedback returns through CI, not a private backend endpoint.
3. **Main ↔ Actions Rank:** Actions Rank checks out Main read-only at the exact candidate SHA, runs cross-repository gates, and reports pass/fail evidence. It never deploys Main or writes D1.
4. **Main ↔ Federation:** Main consumes the protocol library at an immutable SHA. Protocol fixtures and Main runtime tests run together.
5. **Main ↔ CDN compatibility:** Main's Blogger-native playback behavior is checked against range, seeking, token and cache-isolation fixtures. CDN compatibility code is not deployed as a media proxy.
6. **Algorithm → Actions Rank → Main:** Ranking research is evaluated offline. Only reviewed, deterministic, resource-bounded outputs may be proposed to Main; Main retains candidate selection, authorization, ranking execution and fallback.
7. **Community Notes → Actions Rank → Main:** Research/evaluation outputs are checked offline. Main alone owns note records, ratings, permissions, moderation, appeals and persistence.
8. **Video staging → Main:** The video worker may submit untrusted candidate metadata and short-lived staging references. Main independently re-fetches and verifies blog/post ownership, visibility, idempotency and canonical Blogger references before any durable catalogue update. Staging is not a permanent media origin or general backend.
9. **Data Centre ↔ Actions Rank:** Data Centre supplies data-lifecycle, migration, retention, deletion, recovery, privacy and resource-boundary conformance evidence; it does not become a production data plane or media origin.
10. **Actions Rank → all affected nodes:** A contract or source-pin change fans out compatibility checks to direct dependants, then reports the exact commit, workflow, result and failing contract path.

## Event envelope

Cross-repository notifications use a small, versioned, non-sensitive envelope. The canonical schema belongs in `testagram-api`; this Main document describes the operational contract.

Required fields:

- `schema_version`: positive integer.
- `event_id`: globally unique opaque identifier for deduplication.
- `event_type`: allow-listed event name such as `contract.released`, `repository.changed`, `compatibility.completed` or `evaluation.completed`.
- `producer`: one of the ten registered repository IDs.
- `source_commit`: full immutable 40-character Git commit SHA.
- `contract_version`: version of the relevant API/event contract.
- `occurred_at`: UTC RFC 3339 timestamp.
- `correlation_id`: opaque identifier linking one fan-out cycle.
- `payload_ref`: optional immutable artifact reference; no embedded secrets or private user data.

Consumers must validate schema and producer allow-lists, deduplicate by `event_id`, reject stale/unknown contract versions, and treat all payloads as untrusted. Notifications are at-least-once; handlers must be idempotent. Missed or delayed receipts remain pending/blocked and are checked again by scheduled polling; this GitHub-ledger transport does not claim a bounded exponential dispatch worker or a runtime dead-letter queue.

## Transport and trust boundaries

- GitHub Actions is the repository control plane. Use GitHub-native workflow triggers and repository dispatch only where a scoped GitHub App/token is explicitly configured.
- Use least-privilege `contents: read` for source checkouts. Grant dispatch permission only to the specific automation that needs it. Never pass a broad PAT through repository events.
- Event payloads contain commit IDs, contract versions, correlation IDs and public CI artifact references only. Never include OAuth grants, cookies, API keys, signing keys, emails, private posts, private feed history, or raw behavioral histories.
- Do not execute commands, expressions, URLs, or workflow names supplied by an event payload. Resolve targets from a checked-in allow-list.
- Pin cross-repository dependencies to immutable SHAs; record the source SHA and contract version in every result.
- A missing/offline repository degrades the integration status to `pending` or `blocked`; it never silently counts as compatible.
- No cross-repository workflow may deploy production, mutate DNS, write production D1, or modify member Blogger content.

## End-to-end flow

1. A repository change opens or updates a PR.
2. Its own CI validates local tests, license boundaries and security policy.
3. The contract publisher identifies changed public contracts and emits a minimal event after validation.
4. Actions Rank resolves the dependency graph from the checked-in registry and fans out read-only compatibility jobs to direct dependants.
5. Each dependant validates against the exact source SHA and reports a signed-by-GitHub workflow result with correlation ID, contract version and artifact references.
6. Actions Rank aggregates results into a single mesh status: `pass`, `pending`, `blocked` or `fail`.
7. Main's release gate accepts only required, compatible, immutable pins. It does not accept a missing result as success.
8. Production deployment remains a separate, explicitly approved Main workflow.

## Delivery guarantees and observability

- **Ordering:** do not assume global event ordering. Compare source commit ancestry and contract versions.
- **Delivery:** receiver adapters poll the metadata-only ledger on a schedule (nominally every 15 minutes); delivery is eventual, not real-time, and schedule delays must remain visible.
- **Idempotency:** duplicate event IDs produce no duplicate work or writes; the same event ID with a different digest is a conflict.
- **Retries:** scheduled polling provides eventual retry. There is no separate cross-repository runtime retry worker; do not claim bounded exponential dispatch retries.
- **Backpressure:** publisher, ledger and receiver work remain bounded; missing or delayed receipts stay pending/blocked and never count as success.
- **Traceability:** every event and result carries `event_id`, `correlation_id`, producer, source SHA, consumer SHA and contract version.
- **Failure visibility:** reconciliation reports missing nodes, rejected receipts, conflicts, pending events and unverified events separately.
- **Security:** workflows use read-only checkout by default; only each receiver's own acknowledgment job gets repository-scoped write access; no secrets or private user data in events/artifacts.

## Implementation stages

1. **Contract registry:** land the machine-readable dependency graph and envelope schemas in `testagram-api`; validate all ten node IDs and every edge.
2. **Main integration gate:** consume the immutable registry in Main CI and reject stale/missing pins.
3. **Fan-out orchestrator:** Actions Rank runs idempotent, read-only checks for changed nodes and direct dependants; add bounded retries and result aggregation.
4. **Repository adapters:** add a small contract-validation workflow to each of the ten integrated repositories. No repo imports another repo's private implementation.
5. **Release evidence:** require the complete compatibility matrix before a coordinated release; keep production deployment separately approved.

The contract registry, Main integration gate, Actions Rank ledger verifier, ten ledger receiver adapters, and all nine non-Main Main-hosted push callers are merged. Main and the completed producer runs pass the ten-node read-only compatibility matrix. The controlled event/receipt/reconciliation test is complete. Production runtime event transport is deliberately not implemented or activated; retention/archival acceptance and a separate security review remain prerequisites. This document distinguishes those states rather than treating CI receipt success as production event-bus acceptance.

## Current production observations

- The existing GitHub Actions APP_CRYPTO_SECRET was restored only because the live API Worker lacked the binding. The post-restore cryptographic health endpoint returned HTTP 200, and an anonymous synthetic-cookie request to /api/me returned HTTP 200 with user=null. No account record or encrypted data was modified.
- The public feed endpoint /api/public/posts?maxResults=1&startIndex=1 returned HTTP 200 with zero indexed public posts. The UI's "No public posts" message is therefore an empty-feed state, not a failed API request.
- Cloudflare currently attaches api.blueski.top to Worker service blogger-and-github, while wrangler.toml names blueski-api. This mismatch is recorded; no Worker rename, route transfer or production cutover was performed.
