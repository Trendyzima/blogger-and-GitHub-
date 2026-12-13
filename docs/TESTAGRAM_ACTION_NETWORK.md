# Testagram action network — no VPS required

## Runtime ownership

Testagram does not need a permanently running VPS for its current architecture. Its existing edge runtime is the production API in `Trendyzima/blogger-and-GitHub-`:

- **Frontend:** one React application, with a single navigation registry and a global Action Hub. Internal deep links use stable hash routes so links work on the current static-hosting setup without requiring path-rewrite rules.
- **Cloudflare Worker:** authenticated APIs, permissions, publishing orchestration, social interactions, notification creation, federation HTTP and scheduled dispatch.
- **D1:** canonical social metadata, identity, relationships, moderation, notification outbox, federation delivery jobs, media upload reconciliation and synchronization state.
- **Blogger:** canonical post and image/video binary store. The Worker stores and verifies references and metadata; it does not pretend a local preview is an uploaded video.
- **Cloudflare scheduled Worker:** the current one-minute cron entry dispatches Web Push jobs, reconciles federation accounts and delivery jobs, reconciles Blogger media upload jobs, and synchronizes public creator content. Each branch is isolated with `waitUntil` and error logging; one failure does not synchronously block the others.
- **GitHub Actions:** CI, cross-repository contract verification, editorial automation under its separate human-approval switches, and read-only health/reporting. GitHub-hosted runners are ephemeral jobs, not an always-on server.

## Three-repository contract

| Repository | Runtime responsibility | Integration |
|---|---|---|
| `Trendyzima/blogger-and-GitHub-` | Sole product, frontend, Worker, D1 schema and production deployment | Authoritative source of truth |
| `Trendyzima/federation` | ActivityPub protocol primitives and conformance tests | Immutable dependency pinned at `2da40b6909e7a4260a7bd11ff822acddf2bbb33f`; CI checks protocol behavior against the main runtime |
| `Trendyzima/actions-rank` | Cross-repository integration contract and CI guardrails | Immutable contract checkout pinned in the main CI; not a second API, publisher, database or VPS |

The companion repositories must not be deployed as separate services or given duplicate identity, database, publishing or moderation ownership. Their pins are upgraded deliberately through contract changes and CI.

## Action flow

```mermaid
flowchart TD
  UI[React surfaces and Action Hub] --> API[Authoritative Worker APIs]
  API --> AUTH[Identity, privacy and permission checks]
  AUTH --> D1[(D1 social state and durable job records)]
  D1 --> PUSH[Web Push dispatcher]
  D1 --> FED[Federation delivery dispatcher]
  D1 --> MEDIA[Blogger media reconciliation]
  BLOGGER[Blogger public content] --> SYNC[Shared public content sync]
  SYNC --> D1
  CRON[Cloudflare one-minute scheduled trigger] --> PUSH
  CRON --> FED
  CRON --> MEDIA
  CRON --> SYNC
  FED --> LIB[Federation protocol library]
  CI[GitHub Actions CI] --> RANK[Actions Rank contract]
  CI --> LIB
  EDIT[Human-approved editorial workflow] --> BLOGGER
```

## GitHub Actions service network

The authoritative application repository now has a selectable `.github/workflows/service-network.yml` workflow and reusable `.github/workflows/service-lane.yml` runner. It runs nine bounded service lanes independently:

- **Feed ranking:** personalized ranking regressions, organic ordering, freshness/velocity, feed-session and video-ranking checks.
- **Suggestions:** discovery-signal, topic-generation and Explore/Home discovery regressions.
- **Federation:** runtime integration, delivery reliability, identity and pinned ActivityPub protocol conformance.
- **Media integrity:** Blogger media security/ownership, federated media ingestion/import UI and Blogger bridge regressions.
- **YouTube sources:** OAuth/source-sync contract, video ranking and playback-experience regressions.
- **Automation health:** editorial automation configuration and publishing-ledger health.
- **Notifications:** Web Push endpoint safety, notification discovery and direct-message conversation regressions.
- **Search and discovery:** unified search routing, discovery signals, hashtag discovery and trending discovery.
- **Community and commerce:** community discussions, Q&A, marketplace social commerce and creator-ledger checks.

The lanes run on a six-hour schedule, can be selected manually, and accept narrowly typed `repository_dispatch` events for individual lanes (`feed-ranking`, `suggestions`, `federation`, `media-integrity`, `youtube-sources`, `automation-health`, or `all`). The event payload is deliberately ignored; it carries no member content or credentials. The Actions Rank companion contract requires this workflow to remain present and checks its service lanes. Federation remains the protocol implementation and conformance source; the application repository remains the only production runtime owner.

**Execution boundary:** these GitHub-hosted jobs are elastic, short-lived batch workers for validation and bounded maintenance checks. They are not a VPS, do not stay alive between runs, and do not serve latency-sensitive member feeds. They intentionally receive no production secrets and do not read private member feeds, impersonate users, publish Blogger posts, or mutate production D1. The frontend continues to request personalized suggestions and feeds from the authenticated Worker, which enforces member privacy and ranking preferences. This prevents a scheduled GitHub runner from becoming a second, unsynchronized source of truth.

To evolve this into production background compute, add a durable Worker-owned task record with an idempotency key, lease, bounded retry/backoff and terminal/dead-letter state. A GitHub runner may only receive an opaque task ID and a narrowly scoped, short-lived service capability; it must claim and acknowledge work through authenticated Worker endpoints. Never pass user content, OAuth tokens, Blogger credentials or raw feed records in workflow inputs, repository dispatch payloads, artifacts or logs. Keep actual user-specific ranking and authorization in the Worker unless a future reviewed service protocol explicitly moves a deterministic, privacy-safe computation out of it.

## Reliability boundaries

1. User-facing writes must be authenticated, permission-checked, validated and persisted before the UI reports success.
2. External delivery and reconciliation must use durable D1 job/state records, stable idempotency keys, bounded retries and explicit terminal/dead-letter states where supported.
3. Scheduled jobs are at-least-once in practice: every mutation must tolerate replay. A cron tick is a trigger, not a guarantee of exactly-once execution.
4. Feed ranking remains request-time/personalized and respects blocks, mutes, privacy, and user feed preferences. CI or editorial jobs never impersonate a viewer.
5. Remote federation content remains attributed and untrusted. The protocol library never owns local identity or authorization.
6. Blogger remains canonical media storage. A preview is not a verified upload; a failed or ambiguous provider response must be reconciled before retrying.
7. No VPS is simulated by keeping a GitHub Actions runner alive. If persistent WebSocket actors, queue fan-out or multi-step durable orchestration become necessary, introduce Cloudflare Durable Objects, Queues or Workflows as explicit bindings with plan/quota review, migrations and tests. Do not silently add them or assume they are configured today.

## Frontend action model

The Action Hub is globally available from every route and through `Ctrl/⌘ + K`. It links the unified product surfaces (Home, Explore, search, composer, videos, messages, notifications, Q&A, communities, custom feeds, people, trends, marketplace, federation, curation and settings) and provides refresh and appearance actions. It is a navigation/command layer; the Worker remains the authority for mutations and permissions.

Internal post and profile shares are canonical Testagram hash deep links. Existing `#/post?key=`, `#/profile?userId=` and `#/profile?author=` links remain compatible. The PWA manifest makes the same app installable; offline support caches only the application shell, never private feeds, API responses or messages.

## Operational follow-through

- Keep the one-minute Worker schedule as a small dispatcher, not a place for unbounded synchronous work.
- Observe scheduled failures, queue age, retry counts, dead-letter counts, sync lag and per-provider health.
- Add a new background binding only when the owning workflow needs it and its idempotency/recovery behavior is tested.
- Production deployment remains an explicit release action. DNS changes are never coupled to a routine frontend release.

## X.com-first product hierarchy

X.com is the primary product reference for Testagram's user experience. Home is a conversation-first timeline, not a discovery landing page:

1. Home heading and For you / Following feed controls.
2. Prominent post composer connected to the existing Testagram publishing flow.
3. Compact public post cards with replies, reposts, likes, bookmarks and quote actions.
4. Search, notifications, profiles, mentions, trends and public video discovery.
5. Trending and suggested creators in supporting rails; communities, Q&A, marketplace and federation remain reachable through the same navigation and Action Hub.

Large discovery modules and onboarding panels must not precede or displace the Home composer and timeline. Broader people, community, page, question and creator discovery belongs in Explore. Bluesky is a secondary reference only for user-directed custom feeds and open social-web/federation affordances. Testagram retains its own brand, identity, Blogger publishing ownership, privacy and moderation rules.

The Home hierarchy is regression-tested in tool/test_x_home_timeline.mjs and in real desktop/mobile Chromium acceptance. Route changes must reveal the mobile navigation; the global Action Hub must remain clear of the primary mobile Create control.
